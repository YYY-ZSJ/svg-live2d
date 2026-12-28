"""Edit, animate, reopen and export an authored Bézier ink layer. Verify native fallback for an actual gradient."""
import argparse
import json
from pathlib import Path
import tempfile
from xml.etree import ElementTree as ET

from playwright.sync_api import sync_playwright
from observe import browser_for,open_page,pack
from test_export_media import difference,run_export,screenshot_surface,truth_page
from test_hair_fork_authored import capture
from test_visible_ink_motion import AREA,group_with_id
from test_native_layer import native_layer
import numpy as np


def run(out):
    out.mkdir(parents=True,exist_ok=True);source=AREA/'separate-layers.svgrig.json'
    art=json.loads(source.read_bytes());stroke='native-path-16'
    d=group_with_id(art['source']['svg'],stroke)[1]['d']
    with tempfile.TemporaryDirectory() as folder,sync_playwright() as api,browser_for(api) as browser:
        tmp=Path(folder);editor=tmp/'editor.html';pack(source,editor,'editor')
        page=open_page(browser,editor,(1280,900),False)
        panel=page.locator('details').filter(has=page.get_by_label('建模类别')).first
        panel.locator('summary').first.click();panel.get_by_label('建模类别').select_option('meshLink')
        panel.get_by_label('建模条目',exact=True).select_option('paint-link')
        panel.get_by_label('链接材质绘制方式').select_option('path')
        panel.get_by_role('button',name='保存附件或链接材质').click()
        def draw(time):
            return page.evaluate("""([t,id])=>{const r=studio.seek(t).modeling.meshes['strand-paint-lines'];
              return [r.rendering,document.querySelector('#drawing svg').getElementById(id).getAttribute('d')]}""",[time,stroke])
        def dispatch(c):return page.evaluate('c=>studio.dispatch(c)',c)
        neutral=draw(0);extreme=draw(.5);opposite=draw(1.5)
        assert neutral[0]['method']=='source-affine' and neutral[1]==d
        assert extreme[0]=={'method':'bezier-paths','paths':15} and opposite[1]!=extreme[1]!=d,extreme[0]
        assert draw(0)[1]==d and draw(.5)==extreme
        dispatch({'op':'undo'});assert draw(.5)[0] is None
        dispatch({'op':'redo'});assert draw(.5)==extreme
        dispatch({'op':'point','id':stroke,'index':1,'x':88.7,'y':477.5})
        edit_rest=draw(0)[1];edit=draw(.5);assert edit_rest!=d and edit[1]!=extreme[1] and edit[0]==extreme[0]
        dispatch({'op':'undo'});assert draw(.5)==extreme
        dispatch({'op':'redo'});assert draw(.5)==edit
        dispatch({'op':'style','id':stroke,'name':'fill','value':'url(#v2back_hair_back_L2)'})
        fallback=draw(.5)[0]
        assert fallback['method']=='bezier-paths' and fallback['paths']==14 and '实色' in fallback['reason'],fallback
        assert fallback['nativePaths']==fallback['sampledPaths']==1 and fallback['sampledFaces']>0
        assert fallback['heaviest']=={'id':stroke,'faces':fallback['sampledFaces']}
        gradient=page.evaluate('studio.snapshot()')
        dispatch({'op':'undo'});assert draw(.5)==edit
        draw(0);project=out/'edited-ink.svgrig.json'
        with page.expect_download() as dl:page.locator('#save').evaluate('b=>b.click()')
        dl.value.save_as(project);page.close()
        stored=json.loads(project.read_bytes());assert group_with_id(stored['source']['svg'],stroke)[1]['d']==edit_rest
        check=native_layer(browser,tmp,gradient,'strand-paint-lines',stroke,[(1024,768)],[.5,1.5],['hand-pose','strand-body'])
        player=tmp/'player.html';pack(project,player);page=open_page(browser,player,(1024,768),False)
        assert draw(0)[1]==edit_rest and draw(.5)==edit and draw(2)[1]==edit_rest
        page.close();size=(1024,768);t=.5
        display=truth_page(browser,player,size);expected=screenshot_surface(display,t);display.close()
        file=tmp/'posed.svg';run_export(project,file,'--width','1024','--height','768','--time',str(t))
        root=ET.parse(file);match=[n for n in root.iter() if n.get('id')==stroke]
        assert len(match)==1 and match[0].get('d')==edit[1]
        page=browser.new_page(viewport=dict(zip(('width','height'),size)));page.goto(file.as_uri())
        diff=difference(expected,np.asarray(capture(page),dtype=np.int32));page.close();assert diff['max']==0,diff
        evidence={'extentDegrees':[-14,14],'pathCount':extreme[0]['paths'],'sourceRestored':True,
                  'saveReopenUndoRedo':True,'gradientFallback':fallback,'vsNative':check,'exportedPoseRetainsStrokeId':stroke,
                  'directlyOpenedSvgVsRuntime':diff,'editedRest':edit_rest,'posedCommands':len(edit[1].split())}
        (out/'editor.json').write_text(json.dumps(evidence,ensure_ascii=False,indent=2)+'\n',encoding='utf8',newline='\n')
        print(evidence)


if __name__=='__main__':
    p=argparse.ArgumentParser(description=__doc__);p.add_argument('output',type=Path);run(p.parse_args().output)
