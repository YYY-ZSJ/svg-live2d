"""Move a source anchor across the confirmed shoe contact and reopen its new binding pose."""
import argparse
import tempfile
import zipfile
from pathlib import Path

from playwright.sync_api import sync_playwright
from observe import HERE,browser_for,open_page,pack
from test_export_media import difference,pixels,run_export,screenshot_surface,truth_page
from verify_skin_regions import read
from verify_structure import write

CASE=HERE/'examples/holdout/footwear-context/ankle-review/contact/replays/firkin'
TARGET='path18562'


def run(out):
    with tempfile.TemporaryDirectory() as tmp,sync_playwright() as api,browser_for(api) as browser:
        work=Path(tmp);source=work/'before.json';saved=work/'after.json'
        with zipfile.ZipFile(CASE/'editable.zip') as z:source.write_bytes(z.read('contact.svgrig.json'))
        entry=work/'editor.html';pack(source,entry,'editor');page=open_page(browser,entry,(1240,880),False)
        method=lambda:page.evaluate("id=>studio.seek(.5).modeling.meshes[id].rendering.method",TARGET)
        assert method()=='source-affine'
        # Place one existing endpoint on the fixed side of the authored boundary in source space.
        local=page.evaluate("""id=>{studio.seek(0);const model=studio.snapshot(),s=model.rig.skins.find(s=>s.regionBinding);
          const [a,b]=s.regionBinding.frame,margin=s.regionBinding.regions[0].margin,dx=b[0]-a[0],dy=b[1]-a[1],n=Math.hypot(dx,dy);
          const point=new DOMPoint((a[0]+b[0])/2+dy/n*margin,(a[1]+b[1])/2-dx/n*margin);
          const svg=document.querySelector('#drawing svg'),target=svg.getElementById(id);
          const p=point.matrixTransform(svg.getScreenCTM()).matrixTransform(target.getScreenCTM().inverse());return [p.x,p.y]}""",TARGET)
        cmd={'op':'point','id':TARGET,'segment':1,'role':'end','x':local[0],'y':local[1]}
        page.evaluate('c=>studio.dispatch(c)',cmd);assert method()=='svg-sampling'
        page.locator('#undo').click();assert method()=='source-affine'
        page.locator('#redo').click();assert method()=='svg-sampling'
        with page.expect_download() as pending:page.locator('#save').evaluate('b=>b.click()')
        pending.value.save_as(saved);page.close()
        a,b=read(source),read(saved)
        assert a['rig']==b['rig'] and a['animation']==b['animation'] and a['source']['svg']!=b['source']['svg']
        size=tuple(read(CASE/'replay.json')['sourceSize']);shots=[]
        for project in (source,saved):
            player=project.with_suffix('.html');pack(project,player);page=truth_page(browser,player,size)
            shots.append(screenshot_surface(page,.5))
            if project==saved:
                assert page.evaluate("id=>renderTruth(.5).modeling.meshes[id].rendering.method",TARGET)=='svg-sampling'
                assert difference(screenshot_surface(page,0),screenshot_surface(page,2))['max']==0
            page.close()
        edit=difference(*shots);assert edit['over8']>0
        limit=work/'after.svg';run_export(saved,limit,'--width',str(size[0]),'--height',str(size[1]),'--time','.5')
        page=browser.new_page(viewport=dict(zip(('width','height'),size)),offline=True);page.goto(limit.as_uri())
        comparison=difference(shots[-1],pixels(page.screenshot(omit_background=True)));page.close()
        assert comparison['max']==0,comparison
        write(out,{'source':a['source']['sha256'],'target':TARGET,'size':size,'command':cmd,'poseSeconds':.5,
                   'paintMethods':['source-affine','svg-sampling','source-affine','svg-sampling'],
                   'changedPixels':edit,'reopenedLoopMax':0,'preservedRigAndAnimation':True,'independentSvgVsReopened':comparison})


if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__);parser.add_argument('output',type=Path)
    run(parser.parse_args().output)
