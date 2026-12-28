"""单独核对公共分层样稿，参考颜色直接来自 PSD 中保存的 RGB 合成图。"""
import argparse
import hashlib
import io
import json
from pathlib import Path

import numpy as np
from PIL import Image
from observe import browser_for, open_page, sync_playwright
from test_export_display import export_bytes

BASE='https://github.com/psd-tools/psd-tools/blob/main/tests/psd_files/'
CASES={
    '2layers':('406ddf7cbf5a1065b992b9c0d2a59be6290a371b90f23b9a04c0e6bbc94beb0c',0),
    'group':('1aaf572b69f0b0fa7c04b7b3a14c97e310a0c7bbdc06e733c9dd0d0cdcf7df1c',1),
    'mask':('a6928c0e306022d474876e61f4b1dc5b7c1ed1e1cb422e6e72511da0a6aae90b',1),
    'clipping-mask':('0a44262635e68fe2c6823eed6cb840ddc43b9d2620c8d6948e1aae81291ac55a',3)
}


def compare(page,source,expected,out):
    digest=hashlib.sha256(source.read_bytes()).hexdigest()
    assert digest==expected[0],source
    panel=page.get_by_text('分层 PSD · 打开与更新',exact=True).locator('..')
    panel.locator('input[type=file]').set_input_files(source)
    panel.locator('[data-open]').click()
    page.wait_for_function("""()=>{const t=document.querySelector('[aria-label="PSD 图层报告"]').textContent;
        return !!t&&!t.startsWith('正在读取')}""")
    report=panel.locator('[aria-label="PSD 图层报告"]').inner_text()
    info=page.evaluate("""()=>{const m=studio.snapshot();return {source:m.source.name,view:m.view,
        paths:studio.layers({term:'path',limit:200}).rows.filter(n=>n.tag==='path').length,textures:Object.keys(m.resources??{}).length}}""")
    assert info['source']==source.name and info['paths']==expected[1],(info,report[:200])
    with Image.open(source) as image:
        width,height=image.size
        ref=np.asarray(image.convert('RGB')).astype('i2')
    assert info['view']==[0,0,width,height]
    png=export_bytes(page,dict(format='png',width=width,height=height))
    (out/(source.stem+'.png')).write_bytes(png)
    result=np.asarray(Image.open(io.BytesIO(png)).convert('RGBA')).astype('i2')
    delta=np.abs(result[:,:,:3]-ref)
    stats=dict(**info,sha256=digest,url=BASE+source.name,mae=float(delta.mean()),max=int(delta.max()),
               strong=float((delta.max(axis=2)>48).mean()),minAlpha=int(result[:,:,3].min()))
    print(source.name,info['paths'],info['textures'],round(stats['mae'],4),stats['max'],round(stats['strong'],5),stats['minAlpha'],flush=True)
    return stats


def run(editor,assets,out):
    out.mkdir(exist_ok=True,parents=True)
    with sync_playwright() as api,browser_for(api) as browser:
        page=open_page(browser,editor,(1180,790),False)
        page.context.set_offline(True)
        data={'chrome':browser.version,'cases':[]}
        for name,expected in CASES.items():
            data['cases'].append(compare(page,assets/(name+'.psd'),expected,out))
            (out/'reference.json').write_text(json.dumps(data,indent=2),encoding='utf8')
        for item in data['cases']:
            assert item['mae']<1 and item['strong']<.01 and item['minAlpha']==255,item


if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('editor',type=Path)
    parser.add_argument('assets',type=Path)
    parser.add_argument('output',type=Path)
    opts=parser.parse_args()
    run(opts.editor,opts.assets,opts.output)
