"""Compare sparse two-axis character style corrections with native transforms and an independently placed hair matte."""
import argparse
import json
import math
import shutil
from pathlib import Path
from tempfile import TemporaryDirectory

import numpy as np
from PIL import Image
from playwright.sync_api import sync_playwright
from observe import HERE,open_page,pack,browser_for
from test_export_media import pixels,difference
from test_head_body_views import camera

SOURCE=HERE/'examples/performance-evidence/mouse-speech.svgrig.json'
IDS=['face','lips','fringe','eyeL','eyeR']
SIZE=(356,320)


def geometry(name,yaw,pitch):
    u,v=yaw/16,pitch/10
    w=abs(u*v);a=1 if u>=0 else -1;b=1 if v>=0 else -1
    if name=='face':return [2.4*a*w,1.8*b*w,1-.027*w,1+.018*b*w]
    if name=='fringe':return [-2.8*a*w,-2.3*b*w,1+.012*w,1]
    if name=='lips':return [2.1*a*w,-1.8*b*w,1-.032*w,1]
    far=(name=='eyeL' and u>0) or (name=='eyeR' and u<0)
    return [1.5*a*w,-.8*b*w,1-.065*w,1+.02*w] if far else [0,0,1,1]


def commands(model):
    rows=[]
    for surface in IDS:
        for yaw in [-16,16]:
            for pitch in [-10,10]:
                x,y,sx,sy=geometry(surface,yaw,pitch)
                rows.append({'op':'view.key','id':'look-'+surface,'at':[yaw,pitch],'surface':surface,'axes':['yaw','pitch'],
                             'value':{'move':[x,y],'scale':[sx,sy]}})
    return rows


def pose_at(i,n):
    a=2*math.pi*i/n
    # The first frame and loop endpoint are authored rest. The time sample still drives strand inertia.
    if i in (0,n):return {'yaw':0,'pitch':0,'roll':0,'blink':0,'mouthOpen':0,'mouthWide':0,'brow':0}
    return {'yaw':16*math.sin(a),'pitch':10*math.sin(a*3),'roll':4*math.sin(a*2),'blink':max(0,1-abs((i%24)-12)/3),
            'mouthOpen':.5-.5*math.cos(a*3),'mouthWide':.68*math.sin(a*2),'brow':.36+.3*math.sin(a)}


def author(browser,tmp,rows):
    html=tmp/'editor.html';pack(SOURCE,html,'editor');ui=open_page(browser,html,(1040,800),False)
    p=ui.locator('details').filter(has=ui.get_by_text('关键视角风格修正',exact=True));p.locator('summary').click()
    first=rows[0]
    p.locator('[data-id]').fill(first['id']);p.locator('[data-surface]').select_option('face')
    for k,v in [('x','yaw'),('y','pitch'),('kx','-16'),('ky','-10')]:p.locator('[data-'+k+']').select_option(v)
    for k in ['move','scale']:p.locator('[data-'+k+']').fill(','.join(map(str,first['value'][k])))
    ui.evaluate('studio.seek(1.25)')
    p.locator('[data-preview]').click()
    assert ui.evaluate('[studio.observe().pose.yaw,studio.observe().pose.pitch]')==[-16,-10]
    assert ui.evaluate('studio.snapshot().rig.viewShapes?.length??0')==0
    p.locator('[data-return]').click();p.locator('[data-write]').click()
    ui.wait_for_function('studio.snapshot().rig.viewShapes?.length===1')
    ui.evaluate("commands=>studio.dispatch({op:'batch',commands})",rows[1:])
    ui.locator('#undo').click();assert ui.evaluate('studio.snapshot().rig.viewShapes.length')==1
    ui.locator('#redo').click()
    ui.evaluate('studio.seek(0)')
    with ui.expect_download() as d:ui.locator('#save').click()
    saved=tmp/'shapes.json';d.value.save_as(saved);ui.close();return saved


MOUNT = r"""async ({mode,size})=>{
  const model=studio.snapshot(),{mountDrawing}=await import('studio/runtime.mjs');
  if(mode!=='actual')delete model.rig.viewShapes;
  const slot=document.createElement('div');document.body.replaceChildren(slot);document.querySelectorAll('head style').forEach(n=>n.remove());
  document.body.style.cssText='margin:0;background:transparent';slot.style.cssText='width:'+size[0]+'px;height:'+size[1]+'px';
  const {svg,draw}=mountDrawing(slot,model),attr=m=>'matrix('+[m.a,m.b,m.c,m.d,m.e,m.f].map(x=>+x.toFixed(8)).join(' ')+')';
  const wrappers=new Map();
  for(const s of model.rig.surfaces){
    const island=svg.querySelector('[data-draw-surface="'+s.id+'"]');
    wrappers.set(s.id,island?[island]:s.targets.map(id=>svg.getElementById(id).parentElement));
  }
  const eyes=['eyeL','eyeR'].map(id=>wrappers.get(id)[0]);
  const matte=g=>{
    const id=g.getAttribute('mask')?.match(/^url\(#(.+)\)$/)?.[1];
    return id?svg.getElementById(id):null;
  };
  // The oracle replaces projected transforms after draw(). Refit its mask in
  // that new space using the projected half-extents of the source viewport.
  function refit(g,mask){
    const box=svg.viewBox.baseVal,m=g.getCTM().inverse().multiply(svg.getCTM());
    const c=new DOMPoint(box.x+box.width/2,box.y+box.height/2).matrixTransform(m);
    const w=(Math.abs(m.a)*box.width+Math.abs(m.c)*box.height)/2;
    const h=(Math.abs(m.b)*box.width+Math.abs(m.d)*box.height)/2;
    const x=Math.floor(c.x-w)-1,y=Math.floor(c.y-h)-1;
    const region={x,y,width:Math.ceil(c.x+w)+1-x,height:Math.ceil(c.y+h)+1-y};
    for(const n of [mask,mask.firstElementChild]){
      for(const [k,v] of Object.entries(region))n.setAttribute(k,v);
    }
  }
  window.frame=({p,t,c,planes})=>{
    const observation=draw({...model.pose,...p},{animation:true,time:t});
    if(mode==='oracle'){
      for(const s of model.rig.surfaces){
        if(!c[s.id]&&!c[s.parent])continue;
        const m=new DOMMatrix(planes[s.id]);
        for(const g of wrappers.get(s.id))g.setAttribute('transform',attr(m));
      }
      for(const g of eyes){
        const mask=matte(g);if(!mask)continue;
        refit(g,mask);
        for(const use of mask.querySelectorAll('use')){
          const fg=svg.getElementById(use.getAttribute('href').slice(1));
          use.setAttribute('transform',attr(g.getScreenCTM().inverse().multiply(fg.parentElement.getScreenCTM())));
        }
      }
    }
    const bounds=eyes.map(matte).map(mask=>mask&&[mask,mask.firstElementChild].map(
      node=>['x','y','width','height'].map(k=>+node.getAttribute(k))));
    return {root:observation.rootError,tip:observation.tipTravel,far:observation.occlusion,bounds};
  };
}"""


def run(out):
    out.mkdir(exist_ok=True,parents=True);reference=json.loads(SOURCE.read_bytes());rows=commands(reference);n=48
    rows += [{'op':'project.set','title':'鼠耳 · 五表面关键视角'}, {'op':'motion-settings','loop':True}]
    rows += [{'op':'motion-layer','id':layer['id'],'enabled':False} for layer in reference['animation']['layers'] if layer['enabled']]
    rows += [{'op':'track','name':name,'keys':[[5*i/n,pose_at(i,n)[name],'linear'] for i in range(n+1)]} for name in pose_at(0,n)]
    with TemporaryDirectory() as tmp,sync_playwright() as pw,browser_for(pw) as browser:
        tmp=Path(tmp);saved=author(browser,tmp,rows);player=tmp/'player.html';pack(saved,player,'player')
        pages=[]
        for mode in ['actual','oracle','off']:
            page=open_page(browser,player,SIZE,False);page.evaluate(MOUNT,{'mode':mode,'size':SIZE});pages.append(page)
        take=open_page(browser,player,SIZE)
        peak=0;playback_error=0;changed=0;endpoint=None;neutral=None;tip=0;metas=[];frames=[]
        for i in [*range(n+1),12,36,0]:
            p=pose_at(i,n);t=5*i/n;c={id:geometry(id,p['yaw'],p['pitch']) for id in IDS}
            # Three widely separated projected source points determine each authored plane's native affine.
            world={};planes={}
            for surface in reference['rig']['surfaces']:
                name=surface['id'];cx,cy=surface['center'];x,y,a,b=c.get(name,[0,0,1,1])
                def q(u,v):
                    point=[a*(u-cx)+cx+x,b*(v-cy)+cy+y]
                    return np.array(camera(point,surface,reference['rig']['projection'],p))
                origin=q(0,0);dx=(q(512,0)-origin)/512;dy=(q(0,512)-origin)/512
                world[name]=np.vstack((np.column_stack((dx,dy,origin)),[0,0,1]))
            for surface in reference['rig']['surfaces']:
                name=surface['id'];mat=world[name]
                if surface.get('parent'):mat=np.linalg.solve(world[surface['parent']],mat)
                planes[name]=mat[:2,:].T.ravel().tolist()
            states=[pg.evaluate('data=>frame(data)',{'p':p,'t':t,'c':c,'planes':planes}) for pg in pages]
            assert states[0]['bounds']==states[1]['bounds'],(i,states[0]['bounds'],states[1]['bounds'])
            a,b,off=[pixels(pg.screenshot(omit_background=True)) for pg in pages]
            actual_pose=take.evaluate('t=>studio.seek(t).pose',t)
            assert max(abs(p[k]-actual_pose[k]) for k in p)<1e-12
            white=np.full_like(a,255);white[:,:,:3]=(a[:,:,:3]*a[:,:,3:]+255*(255-a[:,:,3:])+127)//255
            replay=difference(pixels(take.screenshot()),white);playback_error=max(playback_error,replay['max'])
            error=difference(a,b);impact=difference(a,off)
            if error['max']>4:
                prem=lambda im:np.dstack([(im[:,:,:3]*im[:,:,3:]+127)//255,im[:,:,3]])
                err=np.abs(prem(a)-prem(b)).max(axis=2);yy,xx=np.where(err>4)
                print('native deviation',i,error,(int(xx.min()),int(yy.min()),int(xx.max()),int(yy.max())),flush=True)
            peak=max(peak,error['max']);changed=max(changed,impact['over8']);tip=max(tip,states[0]['tip'])
            if i==0:
                if neutral is not None:assert np.array_equal(a,neutral)
                neutral=a
            if i==n:endpoint=difference(a,neutral)
            if i in (8,12,20,36) and len(metas)<4:
                metas.append({'frame':i,'pose':p,'materialReference':error,'styleVsOff':impact,'occlusion':states[0]['far']});frames.append(a)
        assert peak<=4 and changed>100 and tip>0 and endpoint['max']==0,(peak,changed,tip,endpoint,metas)
        assert playback_error<=2,playback_error
        shutil.copyfile(saved,out/'mouse-style.svgrig.json')
        sheet=Image.new('RGBA',(SIZE[0]*2,SIZE[1]*2))
        for i,im in enumerate(frames):sheet.paste(Image.fromarray(im.astype('uint8')),(i%2*SIZE[0],i//2*SIZE[1]))
        sheet.save(out/'mouse-style-poses.png')
        report={'source':reference['source']['sha256'],'size':SIZE,'states':n+1,'additionalSeeks':[12,36,0],'surfaces':IDS,
                'maxNativePremultiplied':peak,'maxChangedOver8':changed,'reopenedTimelineMaxOnWhite':playback_error,'hairTipTravel':tip,'loop':endpoint,'samples':metas}
        for name,data in [('mouse-styles.json',report),('mouse-style-commands.json',{'op':'batch','commands':rows})]:
            (out/name).write_text(json.dumps(data,ensure_ascii=False,indent=2)+'\n',encoding='utf8',newline='\n')
        print(report)
if __name__=='__main__':
    p=argparse.ArgumentParser(description=__doc__);p.add_argument('out',type=Path);run(p.parse_args().out)
