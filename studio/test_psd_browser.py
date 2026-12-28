"""可选的离线 PSD 入口。用生成的二进制读回、改稿、播放及撤销。"""
import argparse
import base64
import io
import json
from pathlib import Path

from PIL import Image
from observe import HERE, browser_for, open_page, pack, sync_playwright
from test_export_display import export_bytes

MOTION="""async ()=>studio.dispatch({op:'batch',commands:[
  {op:'skeleton.set',value:{id:'pin',x:151,y:32,length:30,angle:0}},
  {op:'skin.set',value:{id:'moving',target:'psd-8',weights:{pin:1}}},
  {op:'property-set',id:'slide',value:{kind:'bone',target:'pin',channel:'x',keys:[[0,151],[1,169],[2,151]]}}
]})"""


def frame(page, target, time=0):
    page.evaluate('t=>studio.seek(t)',time)
    png=export_bytes(page,dict(format='png',width=200,height=140))
    target.write_bytes(png)
    result=Image.open(io.BytesIO(png)).convert('RGBA')
    assert result.size==(200,140)
    return result


def check(image, gold, moved=False):
    base=(201,56,36) if gold else (14,120,126)
    mix=tuple(round((a*127+b*128)/255) for a,b in zip(base,(255,178,58)))
    probes={(12,65):(0,0,0,0),(75,51):(*base,255),(77,64):(*mix,255),
            (132,43):(*base,128),(154,40):(0,0,0,0) if moved else (229,49,82,170),
            (170,40):(0,0,0,0),(153,91):(252,220,155,255) if gold else (0,0,0,0)}
    errors=[(point,expected,image.getpixel(point)) for point,expected in probes.items()
            if max(abs(u-v) for u,v in zip(image.getpixel(point),expected))>3]
    assert not errors,errors
    return len(probes)


def run(editor,out):
    out.mkdir(exist_ok=True,parents=True)
    write=(HERE/'test_psd_fixture.mjs').read_text(encoding='utf8').replace('export function','function')
    with sync_playwright() as api,browser_for(api) as browser:
        page=open_page(browser,editor,(1240,810),False)
        page.set_default_timeout(25000)
        page.context.set_offline(True)
        errors=[]
        page.on('pageerror',lambda e:errors.append(str(e)[:180]))
        panel=page.get_by_text('分层 PSD · 打开与更新',exact=True).locator('..')
        def field(key):
            return panel.locator('[data-'+key+']')
        files=[]
        for gold in [False,True]:
            f=out/('new.psd' if gold else 'base.psd')
            f.write_bytes(base64.b64decode(page.evaluate('('+write[write.index('function makePatch'):]+')',gold)))
            files.append(f)
        report=panel.get_by_label('PSD 图层报告')
        def select(file,action):
            panel.locator('input[type=file]').set_input_files(file)
            field(action).click()
            page.wait_for_function("""()=>{const t=document.querySelector('[aria-label="PSD 图层报告"]').textContent;
                return !!t&&!t.startsWith('正在读取')}""")
            print(report.inner_text()[:240],flush=True)
        select(files[0],'open')
        assert page.evaluate('studio.snapshot().view.join()')=='0,0,200,140',report.inner_text()
        a=frame(page,out/'base.png')
        checks=check(a,False)
        page.evaluate(MOTION)
        pose='()=>Array.from({length:49},(_,i)=>studio.seek(i/24).modeling.bones.pin)'
        original=page.evaluate(pose)
        assert abs(original[0][4]-original[24][4])>10
        panel.get_by_text('本次更新范围',exact=True).click()
        panel.locator('textarea').fill('psd-9=psd-8')
        select(files[1],'preview')
        assert field('apply').is_enabled(),report.inner_text()
        assert page.evaluate("studio.snapshot().source.name")=='base.psd'
        checks+=check(frame(page,out/'preview.png'),True)
        field('apply').click()
        page.wait_for_function("!!studio.snapshot().resources['psd/psd-10.png']")
        assert page.evaluate(pose)==original
        checks+=check(frame(page,out/'moved.png',1),True,True)
        page.locator('#undo').click()
        assert frame(page,out/'undo.png').tobytes()==a.tobytes()
        page.locator('#redo').click()
        with page.expect_download() as dl:
            page.locator('#save').click()
        project=out/'saved.svgrig.json'
        dl.value.save_as(project)
        page.close()
        player=out/'player.html'
        pack(project,player)
        q=open_page(browser,player,(1240,810),False)
        assert q.evaluate("!window.agPsd")
        assert q.evaluate(pose)==original
        checks+=check(frame(q,out/'reopened.png'),True)
        assert not errors,errors
        data=dict(chrome=browser.version,offline=True,frames=len(original),probes=checks,
                  undoPixelExact=True,reopen=True,decoderInPlayer=False)
        print(data,flush=True)
        (out/'report.json').write_text(json.dumps(data,indent=2),encoding='utf8')


if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('editor',type=Path)
    parser.add_argument('output',type=Path)
    opts=parser.parse_args()
    run(opts.editor,opts.output)
