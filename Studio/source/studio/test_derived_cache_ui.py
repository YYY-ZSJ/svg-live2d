"""Compare warm SVG/rig edits against fresh players, native rest art, and independent root-space landmarks."""
import base64
import hashlib
import io
import json
import math
import tempfile
import unittest
from pathlib import Path
from PIL import Image
from playwright.sync_api import sync_playwright
from import_svg import import_project
from observe import browser_for,open_page,pack
from test_export_media import difference,pixels

W,H=300,200
PHASES=[0,.5,.25,1,.75]   # Includes an extreme and a backward seek on every revision.
PARENTS=['translate(8 6)','translate(27 9) rotate(9)']
HOLES=['M12 12 L96 13 L87 64 L13 58 Z','M22 17 L96 21 L75 58 L22 47 Z']
COLOR=['#4179a1','#bb4452']
BIND=[[0,0],[105,0],[105,75],[0,75],[52.5,37.5]]
TIP=[13,-8]

def swatch(rgb):
    out=io.BytesIO();Image.new('RGBA',(5,5),(*rgb,255)).save(out,'PNG');return out.getvalue()

def art(parent,stop,hole,badge):
    cloth=f'''<g id="cloth" transform="translate(4 3)" clip-path="url(#window)">
    <path id="surface" d="M4 5H100V70H4Z" fill="url(#ink)"/>
    <path id="line" d="M10 35Q54 17 92 48" fill="none" stroke="#283a41" stroke-width="1.5"/>
    <image id="badge" x="43" y="28" width="14" height="12" href="{badge}"/></g>'''
    return f'''<svg xmlns="http://www.w3.org/2000/svg" width="{W}" height="{H}" viewBox="0 0 150 100"><defs>
    <linearGradient id="ink" x2="1" y2=".7"><stop offset="0" stop-color="{stop}"/><stop offset="1" stop-color="#edb65d"/></linearGradient>
    <clipPath id="window"><path id="opening" d="{hole}"/></clipPath></defs>
    <rect id="paper" width="150" height="100" fill="#edece7"/>
    <g id="oldParent" transform="{PARENTS[0]}">{cloth if parent==0 else ''}</g>
    <g id="newParent" transform="{PARENTS[1]}">{cloth if parent==1 else ''}</g></svg>'''

def source(work,asset):
    path=work/'source.svg';path.write_text(art(0,COLOR[0],HOLES[0],'patch.png'),encoding='utf8')
    m=import_project(path);m['resources']={'patch.png':{'mime':'image/png','data':base64.b64encode(asset).decode(),'sha256':hashlib.sha256(asset).hexdigest()}}
    m['rig']['parameters']={'bend':{'min':0,'max':1}};m['pose']={'bend':0}
    m['rig']['skins']=[{'id':'clothMesh','target':'cloth','mesh':{'vertices':BIND,'triangles':[[0,1,4],[1,2,4],[2,3,4],[3,0,4]]}}]
    m['rig']['forms']=[{'id':'fold','target':'cloth','axes':[{'parameter':'bend','keys':[0,1]}],
                       'keys':[{'at':[1],'value':{'offsets':[[0,0]]*4+[TIP]}}]}]
    m['animation']={'duration':1,'loop':True,'tracks':{'bend':[[0,0,'linear'],[.5,1,'linear'],[1,0]]}}
    file=work/'project.json';file.write_text(json.dumps(m),encoding='utf8');return file

def stage(browser,file,html,mode):
    pack(file,html,mode);page=open_page(browser,html,(1000,740),False)
    page.add_style_tag(content=f'#board{{position:fixed;z-index:20;top:0;left:0;width:{W}px!important;height:{H}px!important;margin:0;box-shadow:none}}#handles{{display:none!important}}')
    return page

def shot(page,t):
    page.evaluate("t=>studio.seek(t)",t);return pixels(page.locator('#drawing').screenshot())

def expected(vertex,offset,w,parent):
    a=math.radians(9*parent);x=vertex[0]+w*offset[0]+4;y=vertex[1]+w*offset[1]+3
    tx,ty=(27,9) if parent else (8,6)
    return [tx+math.cos(a)*x-math.sin(a)*y,ty+math.sin(a)*x+math.cos(a)*y]

class DerivedCaches(unittest.TestCase):
    def test_warm_edits_to_parent_paint_clipping_resource_and_rest_mesh_match_cold_players(self):
        with tempfile.TemporaryDirectory() as tmp,sync_playwright() as api,browser_for(api) as browser:
            work=Path(tmp);assets=[swatch((247,229,139)),swatch((97,59,151))];src=source(work,assets[0])
            warm=stage(browser,src,work/'warm.html','editor');initial=warm.evaluate('studio.source()');first=[];changes=[];restErrors=[];coldErrors=[];errors=[]
            commands=[None,{'op':'reparent','id':'cloth','parent':'newParent','keepLocal':True},
                      {'op':'gradient-stop','id':'ink','index':0,'action':'set','offset':0,'color':COLOR[1]},
                      {'op':'attr','id':'opening','name':'d','value':HOLES[1]},
                      {'op':'resource-set','uri':'patch.png','mime':'image/png','data':base64.b64encode(assets[1]).decode()},
                      {'op':'skin.rebind','id':'clothMesh','bounds':[-3,-3,114,85]}]
            previous=None
            for step,command in enumerate(commands):
                if command:warm.evaluate("c=>studio.dispatch(c)",command)
                if step==0:first=[shot(warm,t) for t in PHASES]
                state=warm.evaluate('studio.snapshot()');saved=work/('state-'+str(step)+'.json');saved.write_text(json.dumps(state),encoding='utf8')
                cold=stage(browser,saved,work/('fresh-'+str(step)+'.html'),'player')
                images=[]
                for t in PHASES:
                    a,b=shot(warm,t),shot(cold,t);images.append(a);coldErrors.append(difference(a,b)['max'])
                    w=1-abs(2*t-1);pos=warm.evaluate("w=>studio.preview({bend:w},{inspectGeometry:true}).modeling.meshes.cloth.surfaceMap.svg",w)
                    points=BIND if step<5 else [[-3,-3],[111,-3],[111,82],[-3,82],[54,39.5]]
                    for i,p in enumerate(pos):errors.append(math.dist(p,expected(points[i],TIP if i==4 else [0,0],w,int(step>0))))
                if previous is not None:changes.append(difference(images[1],previous)['over8'])
                previous=images[1];cold.close()
                png=base64.b64encode(assets[int(step>=4)]).decode()
                raw=work/('independent-'+str(step)+'.svg');raw.write_text(art(int(step>=1),COLOR[int(step>=2)],HOLES[int(step>=3)],'data:image/png;base64,'+png),encoding='utf8')
                native=browser.new_page(viewport={'width':W,'height':H});native.goto(raw.as_uri())
                restErrors.append(difference(images[0],pixels(native.screenshot()))['max']);native.close()
            self.assertEqual(max(coldErrors),0,coldErrors);self.assertLessEqual(max(restErrors),2,restErrors)
            self.assertLess(max(errors),2e-5);self.assertGreater(min(changes),5,changes)
            for _ in commands[1:]:warm.evaluate("studio.dispatch({op:'undo'})")
            self.assertEqual(warm.evaluate('studio.source()'),initial)
            self.assertTrue(all(difference(shot(warm,t),frame)['max']==0 for t,frame in zip(PHASES,first)))
            for _ in commands[1:]:warm.evaluate("studio.dispatch({op:'redo'})")
            self.assertEqual(difference(shot(warm,.5),previous)['max'],0)
            print(json.dumps({'samePhasePairs':len(coldErrors),'coldMax':max(coldErrors),'nativeRestMax':max(restErrors),
                'maxRootPointError':max(errors),'movingPixelsChangedPerEdit':changes,'fullUndoRedo':True}))

if __name__=='__main__':unittest.main()
