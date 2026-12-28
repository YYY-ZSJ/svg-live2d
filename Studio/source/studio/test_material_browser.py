"""Check linear-light RGBA, authored CSS, shared paint, draw order, mesh coverage and standalone SVG."""
import argparse
import base64
import io
import json
import shutil
import tempfile
from pathlib import Path
import numpy as np
from PIL import Image
from playwright.sync_api import sync_playwright
from import_svg import import_project
from observe import HERE,browser_for,open_page,pack
from test_export_media import difference,pixels,screenshot_surface,setup as sleeve,truth_page
from test_motion_events_browser import cli

ART='''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 96 80"><defs>
<linearGradient id="ink"><stop stop-color="#267599"/><stop offset="1" stop-color="#efa775"/></linearGradient>
<mask id="hole"><rect width="74" height="42" fill="white"/><circle cx="36" cy="24" r="3" fill="black"/></mask>
</defs><style>.scene{fill:#426488}.scene>#cloth{filter:opacity(.8)!important}#cloth>.shade{fill:#b45b30!important}
#cloth>.seam{stroke:#ffc55a;stroke-width:2;fill:none}</style><g class="scene"><g id="cloth" mask="url(#hole)">
<rect id="inherited" x="2" y="3" width="20" height="37"/><rect class="shade" id="local" x="25" y="3" width="22" height="37" opacity=".6"/>
<rect id="grad" x="50" y="3" width="22" height="37" fill="url(#ink)"/>
<path class="seam" id="stitch" d="M4 9H69"/></g></g>
<use id="instance" href="#cloth" x="0" y="42" fill="#8158b5"/>
<g id="stack"><rect id="red" x="80" y="8" width="12" height="22" fill="red"/>
<rect id="blue" x="84" y="15" width="10" height="22" fill="blue"/></g></svg>'''
SIZE=(192,160)


def asset(page,format='png',**opts):
    return base64.b64decode(page.evaluate("""async o=>{const b=await studio.exportMedia(o);return await new Promise(done=>{
        const r=new FileReader();r.onload=()=>done(r.result.split(',')[1]);r.readAsDataURL(b);});}""",dict(format=format,**opts)))


def expected(rgba,coeff):
    x=rgba[:3]/255
    linear=np.where(x<=.04045,x/12.92,((x+.055)/1.055)**2.4)
    mixed=np.clip(linear*coeff['multiply']+coeff['add'],0,1)
    out=np.where(mixed<=.0031308,12.92*mixed,1.055*mixed**(1/2.4)-.055)
    return np.append(out*255,rgba[3]*coeff['alpha'])


def scene(tmp):
    p=tmp/'probe.svg';p.write_text(ART,encoding='utf8');m=import_project(p);file=tmp/'probe.json'
    m['animation']['duration']=1;file.write_text(json.dumps(m),encoding='utf8')
    cli('apply',file,'-',command={'op':'batch','commands':[
        {'op':'param.set','id':'turn','value':{'min':0,'max':1}},
        {'op':'track','name':'turn','keys':[[0,0,'linear'],[.5,1,'linear'],[1,0]]},
        {'op':'order.set','value':{'id':'order','parent':'stack','targets':['blue','red'],'parameter':'turn','range':[.5,1]}}]})
    return file


def author(page):
    page.get_by_text('材质颜色关键帧',exact=True).click();f=lambda k:page.locator(f'[data-mat="{k}"]')
    f('owner').select_option('master');f('id').fill('dye');f('target').fill('cloth');f('save').click()
    page.wait_for_function("studio.snapshot().animation.materials?.[0].id==='dye'")
    for k,v in [('at','1'),('multiply','.5,.75,1'),('add','.12,.04,0'),('alpha','.5')]:f(k).fill(v)
    f('save').click();page.wait_for_function('studio.snapshot().animation.materials[0].keys.length===2')
    page.evaluate("""studio.dispatch({op:'material-set',owner:'parameter',id:'rim',value:{target:'cloth',parameter:'turn',
      keys:[{at:0},{at:1,multiply:[1,.8,1],add:[.05,0,.08],alpha:.85}]}})""")
    return page.evaluate('studio.snapshot().source.svg')


def check_browser(browser,tmp,out):
    src=scene(tmp);before=tmp/'before.html';pack(src,before,'editor');base=truth_page(browser,before,SIZE)
    editor=open_page(browser,before,(1150,850),False);tree=author(editor)
    editor.locator('#undo').click();assert not editor.evaluate('studio.snapshot().rig.materials')
    editor.locator('#redo').click();assert len(editor.evaluate('studio.snapshot().rig.materials'))==1
    with editor.expect_download() as d:editor.locator('#save').click()
    saved=out/'material.svgrig.json';d.value.save_as(saved);after=tmp/'after.html';pack(saved,after);p=truth_page(browser,after,SIZE)
    stats=[];images=[]
    for t in [0,.5,1,.25,0]:
        raw=screenshot_surface(base,t);img=screenshot_surface(p,t)
        report=p.evaluate('t=>renderTruth(t).materials.cloth',t)
        if t==0:assert np.array_equal(raw,img)
        colors=[]
        # Inherited paint, CSS !important, gradient, highlight, source-alpha and the masked hole.
        for x,y in [(12,17),(31,17),(57,17),(15,9),(36,24),(12,59),(31,59),(57,59)]:
            a=raw[y*2,x*2];b=img[y*2,x*2]
            if a[3]==0:assert b[3]==0;continue
            estimate=expected(a,report);err=np.abs(b-estimate)
            assert err[3]<=2 and np.max(err[:3])<9,(t,x,y,a,b,estimate)
            colors.append({'xy':[x,y],'rgba':b.tolist(),'expected':estimate.round(2).tolist()})
        assert img[40,172].tolist()==([255,0,0,255] if t in (.5,.25) else [0,0,255,255]),(t,img[40,172])
        picture=pixels(asset(editor,time=t,width=192,height=160));comparison=difference(picture,img)
        assert comparison['over8']==0,comparison
        if len(images)<3:images.append(Image.fromarray(img.astype('uint8')))
        stats.append({'time':t,'samples':colors,'exportDifference':comparison})
    sheet=Image.new('RGBA',(SIZE[0]*3,SIZE[1]))
    for i,im in enumerate(images):sheet.paste(im,(i*SIZE[0],0))
    sheet.save(out/'rgba.png')
    path=out/'pose.svg';path.write_bytes(asset(editor,'svg',time=.5,width=192,height=160));standalone=browser.new_page(viewport={'width':192,'height':160});standalone.goto(path.as_uri())
    solo=pixels(standalone.screenshot(omit_background=True));ref=screenshot_surface(p,.5);assert difference(solo,ref)['over8']==0
    assert json.loads(saved.read_text(encoding='utf8'))['source']['svg']==tree
    for page in (standalone,base,p,editor):page.close()
    return stats


def cloth(browser,tmp):
    src=sleeve(tmp);before=tmp/'sleeve-before.html';pack(src,before);base=truth_page(browser,before,(192,144))
    cli('apply',src,'-',command={'op':'material-set','owner':'parameter','id':'fabric-tone',
        'value':{'target':'cloth','parameter':'bend','keys':[{'at':0},{'at':1,'multiply':[.65,1,.8],'add':[.12,.03,0],'alpha':.65}]}})
    h=tmp/'sleeve-after.html';pack(src,h);p=truth_page(browser,h,(192,144));maximum=0
    for t in [0,.3,.5,.8,1,.5]:
        original=screenshot_surface(base,t);now=screenshot_surface(p,t)
        report=p.evaluate('t=>renderTruth(t)',t);coeff=report['materials']['cloth']
        if t in [0,1]:assert np.array_equal(original,now);continue
        assert p.locator('[data-model-triangle="cloth"]').count()==4
        coords=[(x,y) for y in range(28,105,7) for x in range(36,150,9) if original[y,x,3]>170]
        error=np.array([np.abs(now[y,x]-expected(original[y,x],coeff)) for x,y in coords])
        assert float(np.percentile(error,95))<6 and max(error[:,3])<=2,(t,error.max(axis=0),np.percentile(error,95))
        maximum=max(maximum,float(np.percentile(error,95)))
    p.close();base.close();return maximum


def existing_character(browser,tmp,out):
    source=HERE/'examples/performance-evidence/mouse-speech.svgrig.json'
    path=tmp/'mouse.json';shutil.copyfile(source,path);before=tmp/'mouse-before.html';pack(path,before)
    commands={'op':'batch','commands':[
      {'op':'material-set','owner':'parameter','id':'lit-fringe','value':{'target':'hair_front','parameter':'yaw',
          'keys':[{'at':-16,'multiply':[.72,.87,1.15],'add':[0,.012,.033]}, {'at':0}, {'at':16,'multiply':[1.06,.82,.76],'add':[.05,.015,0]}]}},
      {'op':'material-set','owner':'master','id':'lip-tint','value':{'target':'tongue','keys':[{'at':0},
          {'at':1.75,'multiply':[1.1,.72,.9],'add':[.035,0,0],'alpha':.91},{'at':3}]}}]}
    cli('apply',path,'-',command=commands);after=tmp/'mouse-after.html';pack(path,after)
    view=[168,214,375,327];size=(250,218);a=truth_page(browser,before,size,view);b=truth_page(browser,after,size,view)
    sheet=Image.new('RGBA',(size[0]*3,size[1]*2));stats=[]
    for i,t in enumerate([0,1,2]):
        raw=screenshot_surface(a,t);now=screenshot_surface(b,t);diff=difference(raw,now)
        if t==0:assert diff['max']==0
        else:assert diff['over8']>400,diff
        for j,im in enumerate([raw,now]):sheet.paste(Image.fromarray(im.astype('uint8')),(size[0]*i,size[1]*j))
        stats.append({'time':t,'pixelsChangedOver8':diff['over8'],'coefficients':b.evaluate('t=>renderTruth(t).materials',t)})
    a.close();b.close();sheet.save(out/'mouse-material.png')
    (out/'mouse-material-commands.json').write_text(json.dumps(commands,indent=2),encoding='utf8');return stats


if __name__=='__main__':
    args=argparse.ArgumentParser(description=__doc__);args.add_argument('output',type=Path);out=args.parse_args().output.resolve();out.mkdir(parents=True,exist_ok=True)
    with tempfile.TemporaryDirectory() as t,sync_playwright() as api,browser_for(api) as b:
        tmp=Path(t);result={'timeline':check_browser(b,tmp,out),'mesh95thChannelError':cloth(b,tmp),'speechCharacter':existing_character(b,tmp,out)}
    (out/'rgba.json').write_text(json.dumps(result,indent=2),encoding='utf8');print(result['mesh95thChannelError'])
