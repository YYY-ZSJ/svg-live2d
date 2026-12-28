"""Select authored SVG objects on either side of a curved fork in the packed editor."""
import argparse
import json
import tempfile
from pathlib import Path

from playwright.sync_api import sync_playwright

from observe import HERE, browser_for, open_page, pack, screenshot
from verify_head import diff, picture


def select_at(page, art_point, expected):
    pos = page.evaluate("""([x,y])=>{const m=document.querySelector('#drawing svg').getScreenCTM();
      const p=new DOMPoint(x,y).matrixTransform(m);return [p.x,p.y];}""", art_point)
    page.evaluate("studio.select('paint')")
    page.mouse.click(*pos)
    actual=page.locator('#object').inner_text()
    assert actual==expected, (expected,actual,art_point,page.evaluate('window.pickHits.at(-1)'))
    return {'source':actual,'eventTarget':page.evaluate('window.pickHits.at(-1)')}


def verify(editor, browser):
    page=open_page(browser,editor,(600,540))
    page.evaluate("""()=>{window.pickHits=[];document.querySelector('#drawing').addEventListener('click',
      e=>pickHits.push(e.target.localName),true);}""")
    results=[]
    for wind in [1,-1]:
        page.evaluate("wind=>studio.dispatch({op:'pose',values:{wind}})",wind)
        meshes=page.evaluate("studio.preview({}, {inspectGeometry:true}).modeling.meshes")
        # Samples are just inside each of the three painted sections adjoining the shared root.
        for target in ['hair-base','hair-fine','hair-long']:
            verts=meshes[target]['vertices'];i=len(verts)-6 if target=='hair-base' else 4
            q=[(verts[i][axis]+verts[i+1][axis])/2 for axis in (0,1)]
            result=select_at(page,q,target)
            assert result['eventTarget']=='use', result
            results.append({'wind':wind,**result})
        results.append({'wind':wind,**select_at(page,[95,100],'paper')})
    picked=select_at(page,q,'hair-long')
    before=picture(screenshot(page))
    page.evaluate("id=>studio.dispatch({op:'style',id,name:'opacity',value:'.35'})",picked['source'])
    change=diff(before,picture(screenshot(page)));assert change['pixels_gt2']>100, change
    page.evaluate("studio.dispatch({op:'undo'})")
    assert diff(before,picture(screenshot(page)))['max_rgb']==0
    page.close()
    return {'posedClicks':results,'sourceEditPixelChange':change,'undoMaxRgb':0,'browser':browser.version}


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--output',type=Path)
    args=parser.parse_args()
    with tempfile.TemporaryDirectory() as tmp,sync_playwright() as api,browser_for(api) as browser:
        editor=Path(tmp)/'offline.html';pack(HERE/'modeling-fork.svgrig.json',editor,'editor')
        result=verify(editor,browser)
    report=json.dumps(result,ensure_ascii=False,indent=2)
    if args.output:args.output.write_text(report,encoding='utf8')
    print(report)


if __name__=='__main__':main()
