"""Check native pointer access to the stage history buttons beside the garment inspector."""
import argparse
import tempfile
from pathlib import Path
from playwright.sync_api import sync_playwright
from cloth_reference import EVIDENCE,write_report
from observe import browser_for
from test_cloth_exposure import player
from test_cloth_transfer import read


def layout(page):
    return page.evaluate("""()=>{
        const rect=sel=>document.querySelector(sel).getBoundingClientRect(),column=rect('.workspace');
        const bar=rect('.stage-bar'),button=rect('#redo'),x=button.x+button.width/2,y=button.y+button.height/2;
        const target=document.elementFromPoint(x,y);
        return {columnWidth:column.width,stageBarWidth:bar.width,redoCenterX:x,
            sidePanelLeft:rect('.inspector').left,hit:target.id||target.getAttribute('data-e')||target.tagName};
    }""")


if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__);parser.add_argument('output',type=Path)
    out=parser.parse_args().output.resolve()
    path=EVIDENCE/'sobek-flower'/'confirmed-span'/'left-sleeve'/'left-sleeve.svgrig.json'
    with tempfile.TemporaryDirectory() as scratch,sync_playwright() as api,browser_for(api) as browser:
        page=player(browser,Path(scratch),'layout',read(path),'editor')
        result={}
        page.locator('details').filter(has=page.locator('[data-e="roi"]')).locator('summary').click()
        page.evaluate("studio.dispatch({op:'project.set',title:studio.snapshot().title+' 编辑'})")
        page.locator('#undo').click()
        prior=page.add_style_tag(content='.workspace{grid-template-columns:none}')
        page.evaluate("""()=>{
          const panel=document.querySelector('.inspector'),roi=panel.querySelector('[data-e="roi"]').getBoundingClientRect();
          const redo=document.querySelector('#redo').getBoundingClientRect();
          panel.scrollTop+=(roi.top+roi.height/2)-(redo.top+redo.height/2);
        }""")
        result['previousImplicitColumnAt800']=layout(page)
        assert result['previousImplicitColumnAt800']['redoCenterX']>result['previousImplicitColumnAt800']['sidePanelLeft']
        assert result['previousImplicitColumnAt800']['hit']=='roi'
        prior.evaluate('e=>e.remove()')
        for width in (640,800,1024,1440):
            page.set_viewport_size({'width':width,'height':720})
            page.evaluate("studio.dispatch({op:'project.set',title:studio.snapshot().title+' 编辑'})")
            page.locator('#undo').click()
            result[str(width)]=layout(page)
            assert result[str(width)]['stageBarWidth']==result[str(width)]['columnWidth']
            assert result[str(width)]['hit']=='redo'
            page.locator('#redo').click()
            assert page.evaluate("studio.snapshot().title.endsWith(' 编辑')")
        write_report(out,result);print(result)
