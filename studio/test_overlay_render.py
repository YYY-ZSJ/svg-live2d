"""逐帧核对换网格前后最终绘制，含错位交叉边。"""
import argparse
import json
import subprocess
import tempfile
from pathlib import Path

from observe import HERE,browser_for,open_page,pack,screenshot,sync_playwright
from verify_head import picture,diff,sheet

FIXTURE="""
import {documentSession} from './model.mjs';
import {regularCage} from './keyforms.mjs';
import {migrationFixture} from './test_retopology_fixture.mjs';
const m=migrationFixture(),[cols,rows]=process.argv.slice(1).map(Number);
if(cols)documentSession(m).dispatch({op:'skin.retopology',id:'woven',preserveMotion:true,
    mesh:regularCage(-3,-20,107,40,cols,rows)});
console.log(JSON.stringify(m));
"""

def open_grid(browser,tmp,col,row):
    src=tmp/f"grid-{col}-{row}.json"
    data=subprocess.check_output(['node','--input-type=module','-e',FIXTURE,str(col),str(row)],cwd=HERE)
    src.write_bytes(data)
    pack(src,src.with_suffix('.html'))
    return open_page(browser,src.with_suffix('.html'),(600,360))


def compare(browser,tmp,out):
    grids=[(0,0),(8,4),(7,5)]
    pages=[open_grid(browser,tmp,*grid) for grid in grids]
    stats=[]
    for frame in range(73):
        images=[]
        for page in pages:
            page.evaluate("t=>studio.seek(t)",frame/24)
            images.append(picture(screenshot(page)))
        if frame==36:
            sheet(out/'compare.png',list(zip(['原网格','整倍细分','交叉加密'],images)))
        stats.append([diff(images[0],v) for v in images[1:]])
    result=[]
    for (x,y),column in zip(grids[1:],zip(*stats)):
        result.append({'grid':[x,y],'frames':len(column),'maxRGB':max(s['max_rgb'] for s in column),
                       'peakPixelsGT2':max(s['pixels_gt2'] for s in column),
                       'allPixelsGT2':sum(s['pixels_gt2'] for s in column)})
    return {'chrome':browser.version,'fps':24,'size':[600,360],'samples':result}


if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('output',type=Path)
    out=parser.parse_args().output.resolve()
    out.mkdir(parents=True,exist_ok=True)
    with tempfile.TemporaryDirectory() as d,sync_playwright() as api,browser_for(api) as b:
        report=compare(b,Path(d),out)
    text=json.dumps(report,ensure_ascii=False,indent=2)
    (out/'compare.json').write_text(text,encoding='utf8')
    print(text)
    assert all(s['maxRGB']==0 for s in report['samples']),report
