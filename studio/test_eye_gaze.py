"""Construct separate left/right channels in the UI and check the two real source topologies."""
import argparse
import json
from pathlib import Path
from tempfile import TemporaryDirectory

import numpy as np
from PIL import Image
from playwright.sync_api import sync_playwright
from observe import HERE, open_page, pack, browser_for
from test_export_media import difference, pixels

# The oracle moves original pupil paths in each posed parent's coordinates and applies a native stationary eye-white contour.
OBSERVE = """async ({oracle,size,makeNeutral})=>{
  const m=studio.snapshot(),cfg=structuredClone(m.rig.gazes??[]);if(oracle||makeNeutral)delete m.rig.gazes;
  const {mountDrawing}=await import('studio/runtime.mjs'),ns='http://www.w3.org/2000/svg';
  const slot=document.createElement('div');document.body.replaceChildren(slot);document.querySelectorAll('head style').forEach(s=>s.remove());
  document.body.style.cssText='margin:0;background:transparent';slot.style.cssText='width:'+size[0]+'px;height:'+size[1]+'px';
  const drawing=mountDrawing(slot,m),svg=drawing.svg,defs=document.createElementNS(ns,'defs');svg.prepend(defs);
  const records=[];let seq=0;
  for(const rule of cfg){
    const eye=m.rig.eyes.find(e=>e.surface===rule.surface),white=svg.getElementById(eye.aperture);
    for(const id of [...eye.members.iris,...eye.members.light]){
      const node=svg.getElementById(id),b=node.getBBox(),q=new DOMPoint(b.x+b.width/2,b.y+b.height/2),old=node.getAttribute('transform');
      const r={rule,white,node,q,old};
      if(oracle){
        const g=document.createElementNS(ns,'g');node.before(g);g.append(node);r.g=g;
        const clip=document.createElementNS(ns,'clipPath'),path=document.createElementNS(ns,'path');
        clip.id='oracle-iris-'+(++seq);clip.setAttribute('clipPathUnits','userSpaceOnUse');path.setAttribute('d',white.getAttribute('d'));
        path.setAttribute('clip-rule',getComputedStyle(white).fillRule);clip.append(path);defs.append(clip);r.clip=clip;r.path=path;
      }
      records.push(r);
    }
  }
  const print=m=>'matrix('+[m.a,m.b,m.c,m.d,m.e,m.f].join(' ')+')';
  window.atPose=p=>{
    const obs=drawing.draw({...m.pose,...p}),positions=[];
    for(const r of records){
      const {node,g,white,q,rule}=r;
      if(oracle){
        if(r.old===null)node.removeAttribute('transform');else node.setAttribute('transform',r.old);
        const dx=p[rule.x]*rule.travel[0],dy=p[rule.y]*rule.travel[1];
        if(dx||dy){
          const basis=g.getScreenCTM().inverse().multiply(white.getScreenCTM());
          const source=g.getScreenCTM().inverse().multiply(node.getScreenCTM());
          const shift=basis.multiply(svg.createSVGMatrix().translate(dx,dy)).multiply(basis.inverse());
          node.setAttribute('transform',print(shift.multiply(source)));
          r.path.setAttribute('transform',print(basis));g.setAttribute('clip-path','url(#'+r.clip.id+')');
        }else g.removeAttribute('clip-path');
      }
      const result=q.matrixTransform(node.getScreenCTM()).matrixTransform(white.getScreenCTM().inverse());positions.push([result.x,result.y]);
    }
    return {positions,reported:obs.gaze};
  };
}"""


def testcase(browser, tmp, file, size, travel):
    m=json.loads(file.read_bytes());eyes=m['rig']['eyes'];html=tmp/(file.stem+'.html')
    pack(file,html,'editor');ui=open_page(browser,html,(1080,790),False)
    panel=ui.locator('details').filter(has=ui.get_by_text('双眼开合与视线',exact=True))
    panel.locator('summary').click()
    for i,eye in enumerate(eyes):
        panel.locator('[data-eye]').select_option(eye['surface'])
        for key,val in [('blink',['blinkL','blinkR'][i]),('dx',str(travel[0])),('dy',str(travel[1]))]:panel.locator('[data-'+key+']').fill(val)
        panel.locator('[data-preview]').click()
        assert ui.evaluate('studio.snapshot().rig.gazes?.length??0') == i
        panel.locator('[data-reset]').click()
        panel.locator('[data-apply]').click()
        ui.wait_for_function('n=>studio.snapshot().rig.gazes?.length===n',arg=i+1)
    ui.locator('#undo').click()
    assert ui.evaluate('studio.snapshot().rig.gazes.length')==1
    ui.locator('#redo').click()
    with ui.expect_download() as d:ui.locator('#save').click()
    f=tmp/(file.stem+'-edited.json');d.value.save_as(f);ui.close()
    saved=json.loads(f.read_bytes());assert [e['parameter'] for e in saved['rig']['eyes']]==['blinkL','blinkR']
    player=tmp/(file.stem+'-player.html');pack(f,player,'player')
    pages=[]
    for oracle,neutral in [(False,False),(True,False),(False,True)]:
        p=open_page(browser,player,size,False);p.evaluate(OBSERVE,{'oracle':oracle,'makeNeutral':neutral,'size':size});pages.append(p)
    old=m['rig']['parameters'];peak=0;seen=0;pos_error=0;closed=0;photos=[]
    sequence=[(0,0,0,0,0,0,0),(1,-1,.25,.75,1,-1,1),(-1,1,1,0,-1,1,-1),(.55,.75,0,1,.5,1,1),(1,-1,1,1,1,-1,-1),(-.8,.5,.65,.2,-1,-1,1),(0,0,0,0,0,0,0)]
    original=None
    for j,(x,y,l,r,yaw,pitch,roll) in enumerate(sequence):
        pose={'gazeX':x,'gazeY':y,'blinkL':l,'blinkR':r}
        pose.update({k:v*(old[k]['max'] if v>=0 else -old[k]['min']) for k,v in [('yaw',yaw),('pitch',pitch),('roll',roll)]})
        a,b,disabled=[p.evaluate('q=>atPose(q)',pose) for p in pages]
        raw,ref,base=[pixels(p.screenshot(omit_background=True)) for p in pages]
        delta=difference(raw,ref);peak=max(peak,delta['max']);seen=max(seen,difference(raw,base)['over8'])
        if l==r==1:closed=difference(raw,base)['max']
        expected=[x*travel[0],y*travel[1]]
        pos_error=max(pos_error,float(np.max(np.abs(np.array(a['positions'])-disabled['positions']-expected))))
        assert all(v==expected for v in a['reported'].values())
        if j in [0,1,2]:photos.append(raw)
        if j==0:original=raw
        if j==6:assert np.array_equal(original,raw)
    assert peak<=3 and seen>4 and pos_error<.001 and closed==0,(file.name,peak,seen,pos_error,closed)
    for p in pages:p.close()
    return {'character':m['title'],'source':m['source']['sha256'],'size':size,'eyes':[e['surface'] for e in eyes],'travel':travel,
            'poses':len(sequence),'nativeMaxPremultiplied':peak,'maxLocalError':pos_error,'visibleChangeOver8':seen,
            'closedVsNoGaze':closed,'savedBothEyeChannels':True},photos


def run(out):
    out.mkdir(exist_ok=True,parents=True)
    with TemporaryDirectory() as folder,sync_playwright() as pw,browser_for(pw) as browser:
        a,tmp=[],Path(folder)
        for name,size,travel in [('crystal',[256,256],[4,3]),('mouse-head',[356,320],[8,5])]:
            row,pictures=testcase(browser,tmp,HERE/'examples'/(name+'.svgrig.json'),size,travel);a.append(row)
            sheet=Image.new('RGBA',(size[0]*3,size[1]))
            for i,p in enumerate(pictures):sheet.paste(Image.fromarray(p.astype('uint8')),(i*size[0],0))
            sheet.save(out/(name+'-gaze.png'))
        (out/'gaze.json').write_text(json.dumps(a,ensure_ascii=False,indent=2)+'\n',encoding='utf8',newline='\n')
        print(a)

if __name__=='__main__':
    p=argparse.ArgumentParser(description=__doc__);p.add_argument('out',type=Path);run(p.parse_args().out)
