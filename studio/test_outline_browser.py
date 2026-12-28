"""Compare animated control points to independently edited drawings in a curved hair mesh."""
import argparse
import json
from pathlib import Path
from tempfile import TemporaryDirectory
from xml.etree import ElementTree

from playwright.sync_api import sync_playwright

from observe import browser_for,open_page,pack
from test_export_media import run_export
from test_visible_ink_motion import AREA,group_with_id


def ink(drawing):
    return group_with_id(drawing['source']['svg'],'native-path-16')[1]['d']


def pose(page,time):
    return page.evaluate("""t=>{
      const state=studio.seek(t).modeling.meshes['strand-paint-lines'];
      const d=document.querySelector('#drawing svg').getElementById('native-path-16').getAttribute('d');
      return [state.rendering.method,d];
    }""",time)


def run(out):
    out.mkdir(parents=True,exist_ok=True)
    model=json.loads((AREA/'separate-layers.svgrig.json').read_bytes())
    model['rig']['meshLinks'][0]['render']='path'
    stroke='native-path-16'
    form=dict(id='bend-tip',target=stroke,refs=[[1,'c1']],topology='MCCZ',
              axes=[dict(parameter='swing',keys=[0,14])],
              keys=[dict(at=[14],value=dict(offsets=[[0,-.7]]))])
    assert ink(model).startswith('M72,472 C88.7,478.2 ')
    with TemporaryDirectory() as folder,sync_playwright() as api,browser_for(api) as browser:
        tmp=Path(folder)
        source=tmp/'hair.json'
        source.write_text(json.dumps(model),encoding='utf8')
        editor=tmp/'edit.html'
        pack(source,editor,'editor')
        page=open_page(browser,editor,(1280,910),False,offline=True)
        dispatch=lambda cmd:page.evaluate('cmd=>studio.dispatch(cmd)',cmd)
        times=[0,.125,.25,.375,.5,.625,.75,.875,1,1.5,2]
        originals={t:pose(page,t) for t in times}
        expected={}
        for t in times:
            amount=max(0,1-abs(2*t-1))
            if not amount:
                expected[t]=originals[t]
                continue
            dispatch(dict(op='point',id=stroke,index=1,x=88.7,y=478.2-.7*amount))
            expected[t]=pose(page,t)
            assert expected[t][0]=='bezier-paths' and expected[t]!=originals[t]
            dispatch(dict(op='undo'))
        dispatch(dict(op='outline.set',value=form))
        for t in [*times,*reversed(times),.5,1.5,.5,0]:
            assert pose(page,t)==expected[t],t
        assert ink(page.evaluate('studio.snapshot()'))==ink(model)
        dispatch(dict(op='undo'))
        assert pose(page,.5)==originals[.5]
        dispatch(dict(op='redo'))
        assert pose(page,.5)==expected[.5]
        saved=out/'hair.svgrig.json'
        with page.expect_download() as download:
            page.locator('#save').evaluate('b=>b.click()')
        download.value.save_as(saved)
        page.close()
        player=out/'player.html'
        pack(saved,player)
        page=open_page(browser,player,(1024,768),False,offline=True)
        for t in times:
            assert pose(page,t)==expected[t],t
        page.close()
        svg=out/'hair.svg'
        run_export(saved,svg,'--width','1024','--height','768','--time','.5')
        item=ElementTree.parse(svg).find(".//*[@id='native-path-16']")
        assert item is not None and item.get('d')==expected[.5][1]
    print(dict(times=len(times),different=sum(originals[t]!=expected[t] for t in times),stored=ink(model)==ink(json.loads(saved.read_bytes()))))


if __name__=='__main__':
    parser=argparse.ArgumentParser()
    parser.add_argument('out',type=Path)
    run(parser.parse_args().out)
