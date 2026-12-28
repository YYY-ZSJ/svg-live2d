"""Compare both hair/arm crossings with independently composited native SVG paint orders."""
import argparse
import json
from pathlib import Path
from tempfile import TemporaryDirectory
import numpy as np
from PIL import Image
from playwright.sync_api import sync_playwright
from import_svg import import_project
from observe import browser_for,open_page,pack
from test_export_media import pixels,difference,truth_page,screenshot_surface

SIZE=(240,160)
ART='''<svg xmlns="http://www.w3.org/2000/svg" id="drawing" width="240" height="160" viewBox="0 0 240 160">
<defs><linearGradient id="ink"><stop stop-color="#304080"/><stop offset=".58" stop-color="#867bd4"/><stop offset="1" stop-color="#51417e"/></linearGradient></defs>
<style>#scene > #lock .outline {fill:none;stroke:url(#ink);stroke-width:21;stroke-linecap:round}</style>
<g id="scene"><g id="lock" opacity=".65"><path class="outline" d="M20 125 Q115 -62 215 125"/>
<path d="M20 125 Q115 -62 215 125" fill="none" stroke="#cad4fc" stroke-width="2"/></g>
<g id="sleeve" opacity=".72"><path d="M13 73Q111 62 227 71L227 90Q115 82 13 94Z" fill="#db956e"/>
<path d="M13 88Q115 75 227 84" stroke="#fbe8b8" stroke-width="2" fill="none"/></g></g></svg>'''

def prepare(folder):
    source=folder/'crossing.svg';source.write_text(ART,encoding='utf8');m=import_project(source)
    m['rig'].update(parameters={p:{'min':-1,'max':1} for p in ['turn','neutral']},forms=[
        {'id':'strand-move','target':'lock','axes':[{'parameter':'turn','keys':[-1,0,1]}],'keys':[{'at':[k],'value':{'move':[3*k,-2*k]}} for k in [-1,1]]}])
    m['pose']={'turn':0,'neutral':0}
    m['animation']={'duration':2,'loop':True,'tracks':{'turn':[[0,0,'linear'],[.5,1,'linear'],[1,0,'linear'],[1.5,-1,'linear'],[2,0]]}}
    m['workspace']={'mode':'pose','playing':False}
    base=folder/'base.json';base.write_text(json.dumps(m),encoding='utf8')
    # The original matte and the new order have the same camera, figures, extents and source motion.
    rig=m['rig'];rig['projection']={'origin':[120,80],'focal':500,'yaw':'neutral','pitch':'neutral'}
    rig['surfaces']=[{'id':id,'targets':[id],'depth':0,'center':[120,80],'slope':[0,0]} for id in ['lock','sleeve']]
    rig['occlusion']=[{'id':'old'+str(i),'subject':'sleeve','regionSurface':'sleeve','foreground':'lock','foregroundSurface':'lock',
        'region':[120*i,0,120,160],'driver':'turn','direction':direction,'start':0,'full':1} for i,direction in [(0,1),(1,-1)]]
    old=folder/'matte.json';old.write_text(json.dumps(m),encoding='utf8')
    return base,old,source

def author(browser,base,tmp):
    html=tmp/'author.html';pack(base,html,'editor');ui=open_page(browser,html,(1040,760),False)
    ui.evaluate("studio.setSelection(['lock','sleeve'])")
    panel=ui.locator('details').filter(has=ui.get_by_text('局部交叉绘序',exact=True));panel.locator('summary').click()
    panel.locator('[data-select]').click();assert panel.locator('[data-parent]').input_value()=='scene'
    for i,(name,lo,hi) in enumerate([('left',.25,1),('right',-1,-.25)]):
        panel.locator('[data-id]').fill(name);panel.locator('[data-param]').select_option('turn')
        panel.locator('[data-region]').fill(f'{120*i},0,120,160');panel.locator('[data-min]').fill(str(lo));panel.locator('[data-max]').fill(str(hi))
        panel.locator('[data-apply]').click()
    assert ui.evaluate('studio.snapshot().rig.crossings.length')==2
    ui.locator('#undo').click();assert ui.evaluate('studio.snapshot().rig.crossings.length')==1
    ui.locator('#redo').click();assert ui.evaluate('studio.snapshot().rig.crossings.length')==2
    with ui.expect_download() as download:ui.locator('#save').click()
    saved=tmp/'crossings.json';download.value.save_as(saved);ui.close();return saved

def check_stage_picking(browser,html):
    ui=open_page(browser,html,(1060,800),False)
    ui.evaluate("studio.preview({turn:1});studio.setSelection([])")
    for side,subject in [(0,'lock'),(1,'sleeve')]:
        point=ui.evaluate("""([side,subject])=>{
          const scene=document.querySelector('#drawing #scene'),lock=scene.querySelector('#lock'),sleeve=scene.querySelector('#sleeve');
          const m=scene.getScreenCTM();
          for(let y=67;y<90;y++)for(let x=side*120+4;x<(side+1)*120-4;x++){
            const p=new DOMPoint(x,y).matrixTransform(m),sx=Math.floor(p.x)+.5,sy=Math.floor(p.y)+.5;
            const hits=document.elementsFromPoint(sx,sy);
            if(!sleeve.contains(hits[0])||!hits.some(n=>lock.contains(n)))continue;
            const owner=subject==='lock'?lock:sleeve,target=hits.find(n=>owner.contains(n)&&n.id);
            if(target)return {x:sx,y:sy,id:target.id};
          }
        }""",[side,subject])
        assert point,(side,subject)
        ui.mouse.click(point['x'],point['y'])
        assert ui.evaluate('studio.getSelection()')==[point['id']],(side,point,ui.evaluate('studio.getSelection()'))
    ui.close()

def run(out):
    with TemporaryDirectory() as folder,sync_playwright() as pw,browser_for(pw) as browser:
        tmp=Path(folder);base,old,src=prepare(tmp);saved=author(browser,base,tmp)
        html=tmp/'output.html';pack(saved,html,'editor');check_stage_picking(browser,html);actual=truth_page(browser,html,SIZE)
        before=tmp/'before.html';pack(old,before);prior=truth_page(browser,before,SIZE)
        views=[browser.new_page(viewport={'width':240,'height':160}) for _ in range(2)]
        for page in views:page.goto(src.as_uri())
        views[1].evaluate("document.getElementById('scene').append(document.getElementById('lock'))")
        worst=0;above=0;errors=[];sheet=[];previous=None
        for i in [*range(49),12,36,0]:
            t=i/24
            # Reconstruct the registered triangle wave from its four linear intervals.
            k=min(int(2*t),3);w=t*2-k;keys=(0,1,0,-1,0);v=keys[k]*(1-w)+keys[k+1]*w
            for page in views:page.evaluate("u=>document.getElementById('lock').setAttribute('transform','translate('+3*u+' '+(-2*u)+')')",v)
            normal,swapped=[pixels(p.screenshot(omit_background=True)) for p in views]
            reference=normal.copy()
            if v>=.25:reference[:,:120]=swapped[:,:120]
            if v<=-.25:reference[:,120:]=swapped[:,120:]
            image=screenshot_surface(actual,t);d=difference(image,reference)
            worst=max(worst,d['max']);above=max(above,d['over2'])
            if i==0:
                if previous is not None:assert np.array_equal(image,previous)
                previous=image
            if i in [12,36] and len(errors)<2:
                b=screenshot_surface(prior,t);errors.append({'time':t,'oldMatte':difference(b,reference),'localOrder':d})
                sheet.extend([b,reference,image])
        out.mkdir(exist_ok=True,parents=True);canvas=Image.new('RGBA',(3*240,2*160))
        for i,pixels_ in enumerate(sheet):canvas.paste(Image.fromarray(pixels_.astype('uint8')),(i%3*240,i//3*160))
        canvas.save(out/'double-crossing.png')
        sub=json.loads(saved.read_bytes());sub['rig']['crossings'][0]['region'][2]=56.5
        subpath=tmp/'half.json';subpath.write_text(json.dumps(sub),encoding='utf8')
        halfhtml=tmp/'half.html';pack(subpath,halfhtml);half=truth_page(browser,halfhtml,SIZE)
        for view in views:view.evaluate("document.getElementById('lock').setAttribute('transform','translate(3 -2)')")
        normal,swapped=[pixels(p.screenshot(omit_background=True)) for p in views]
        ref=normal.copy();ref[:,:56]=swapped[:,:56]
        # Swapping ordinary source-over does not change the combined alpha. Only its color mixes on this edge.
        ref[:,56]=(normal[:,56]+swapped[:,56]+1)//2
        fractional=difference(screenshot_surface(half,.5),ref)
        r={'source':json.loads(base.read_bytes())['source']['sha256'],'size':SIZE,'materialOpacity':[.65,.72],'regions':[[0,0,120,160],[120,0,120,160]],'nativeOrderReference':True,'frames':49,'extraSeeks':[.5,1.5,0],
           'maxPremultipliedChannel':worst,'maxPixelsOver2':above,'extremes':errors,'fractionalEdge':fractional,'undoRedoReopen':True}
        (out/'double-crossing.json').write_text(json.dumps(r,ensure_ascii=False,indent=2)+'\n',encoding='utf8',newline='\n')
        print(r);assert all(row['oldMatte']['over8']>50 for row in errors)
        assert above<10 and worst<=5,(above,worst)
        assert fractional['max']<=3,fractional
if __name__=='__main__':
    p=argparse.ArgumentParser(description=__doc__);p.add_argument('out',type=Path);args=p.parse_args();run(args.out)
