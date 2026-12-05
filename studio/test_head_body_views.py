"""Compare each projected surface with independent camera and joint arithmetic at both movement limits."""
import argparse
import itertools
import json
import math
from pathlib import Path
from tempfile import TemporaryDirectory

from PIL import Image
import numpy as np
from playwright.sync_api import sync_playwright
from observe import HERE,open_page,pack,browser_for
from test_export_media import pixels,difference

PRIMARY='@project'
TORSO='body-view'
CASES={'mouse-head':([350,545],1350.,14,6),'pink-costume':([550,790],2000.,10,5)}


def camera(q,s,v,pose):
    # Transform the authored surface point and its tangent-plane depth as scalars.
    cx,cy=v['origin'];x,y=q[0]-cx,q[1]-cy
    mx,my=s['center'];z=s['depth'];sx,sy=s['slope']
    z_at=z+sx*(q[0]-mx)+sy*(q[1]-my)
    a,b=map(math.radians,[pose[v['yaw']],pose[v['pitch']]])
    ca,sa,cb,sb=math.cos(a),math.sin(a),math.cos(b),math.sin(b)
    depth_center=sb*(my-cy)+cb*(-sa*(mx-cx)+ca*z)
    k=v['focal']/(v['focal']-depth_center+z)
    return [cx+k*(ca*x+sa*z_at),cy+k*(cb*y-sb*(-sa*x+ca*z_at))]


def turn(q,pivot,angle):
    r=math.radians(angle);x,y=q[0]-pivot[0],q[1]-pivot[1]
    return [pivot[0]+x*math.cos(r)-y*math.sin(r),pivot[1]+x*math.sin(r)+y*math.cos(r)]


def expect(q,s,m,pose,is_pink):
    rig=m['rig']
    if is_pink:
        # The authored test probes all carry full torso weights, outside the static mesh.
        q=turn(turn(q,[550,776],.7*pose['sway']),[550,790],.3*pose['sway'])
    for v in reversed(s['views']):
        basis=rig['projection'] if v==PRIMARY else rig['viewControls'][0]
        q=camera(q,s,basis,pose)
    if PRIMARY in s['views']:
        q=turn(q,rig['bone']['pivot'],pose['roll'])
    return q


def configure(ui,m,name):
    origin,focal,yr,pr=CASES[name]
    ui.evaluate("ranges=>studio.dispatch({op:'batch',commands:ranges.map(([id,v])=>({op:'param.set',id,value:{min:-v,max:v,default:0}}))})",
                [['bodyYaw',yr],['bodyPitch',pr]])
    panel=ui.locator('details').filter(has=ui.get_by_text('头身分层投影',exact=True))
    panel.locator('summary').click()
    for k,v in [('id',TORSO),('origin',','.join(map(str,origin))),('focal',str(focal))]:panel.locator('[data-'+k+']').fill(v)
    panel.locator('[data-yaw]').select_option('bodyYaw');panel.locator('[data-pitch]').select_option('bodyPitch')
    panel.locator('[data-save]').click()
    ui.wait_for_function('studio.snapshot().rig.viewControls?.length===1')
    if name=='mouse-head':
        ui.evaluate("""()=>studio.dispatch({op:'binding.set',kind:'surface',value:{id:'costume',targets:['body','cape','pendant'],
          center:[350,540],slope:[.12,-.03],depth:18,views:['body-view']}})""")
    # Author the face in the UI. Enter the remaining surface assignments through the same document operation.
    panel.locator('[data-surface]').select_option('face');panel.locator('[data-camera]').select_option(TORSO)
    panel.locator('[data-add]').click();panel.locator('[data-up]').click();panel.locator('[data-bind]').click()
    ui.wait_for_function("studio.snapshot().rig.surfaces.find(s=>s.id==='face').views?.join()==='body-view,@project'")
    rules=[]
    for s in m['rig']['surfaces']:
        if s['id']=='face':continue
        views=[TORSO] if s['id']=='garment' else [TORSO,PRIMARY]
        rules.append({'op':'binding.set','kind':'surface','value':{**s,'views':views}})
    ui.evaluate("commands=>studio.dispatch({op:'batch',commands})",rules)
    ui.locator('#undo').click();ui.locator('#redo').click()


PREP="""async ([specs,size])=>{
  const m=studio.snapshot(),{mountDrawing}=await import('studio/runtime.mjs');
  const slot=document.createElement('div');document.body.replaceChildren(slot);document.querySelectorAll('head style').forEach(a=>a.remove());
  document.body.style.cssText='margin:0;background:transparent';slot.style.cssText='width:'+size[0]+'px;height:'+size[1]+'px';
  const {svg,draw}=mountDrawing(slot,m);
  const probes=specs.map(id=>{const node=svg.getElementById(id),b=node.getBBox();
    return {node,points:[[.2,.2],[.5,.5],[.8,.8]].map(([x,y])=>new DOMPoint(b.x+b.width*x,b.y+b.height*y))};});
  window.probePose=pose=>{draw({...m.pose,...pose});return probes.map(({node,points})=>{
    const mat=svg.getScreenCTM().inverse().multiply(node.getScreenCTM());
    return points.map(p=>{const q=p.matrixTransform(mat);return [q.x,q.y];});});};
}"""


def measure(browser,tmp,name,out):
    source=HERE/'examples'/(name+'.svgrig.json');m=json.loads(source.read_bytes())
    html=tmp/(name+'.html');pack(source,html,'editor');ui=open_page(browser,html,(1024,768),False)
    configure(ui,m,name)
    with ui.expect_download() as d:ui.locator('#save').click()
    saved=tmp/(name+'-views.json');d.value.save_as(saved);ui.close()
    m=json.loads(saved.read_bytes());rig=m['rig'];is_pink=name=='pink-costume'
    commands=[{'op':'param.set','id':k,'value':rig['parameters'][k]} for k in ['bodyYaw','bodyPitch']]
    commands += [{'op':'binding.set','kind':'view','value':v} for v in rig['viewControls']]
    commands += [{'op':'binding.set','kind':'surface','value':s} for s in rig['surfaces']]
    (out/(name+'-controls.json')).write_text(json.dumps({'op':'batch','commands':commands},ensure_ascii=False,indent=2)+'\n',encoding='utf8',newline='\n')
    ids=['face','eyePlane','lips','bow','garment'] if is_pink else ['face','nose','leftEar','rightEar','lips','costume']
    surfaces=[next(s for s in rig['surfaces'] if s['id']==k) for k in ids]
    size=[281,350] if is_pink else [356,320]
    # Capture actual geometry after all source ancestors and camera wrappers, not the predicted inspector landmarks.
    pages=[]
    for i,doc in enumerate([saved,source]):
        html=tmp/(name+str(i)+'.html');pack(doc,html,'player');p=open_page(browser,html,size,False)
        targets=[s['targets'][0] for s in surfaces];p.evaluate(PREP,[targets,size]);pages.append(p)
    actual,base=pages
    zero=dict.fromkeys(m['pose'],0);rest=actual.evaluate('p=>probePose(p)',zero)
    base.evaluate('()=>probePose({})')
    neutral=difference(pixels(actual.screenshot(omit_background=True)),pixels(base.screenshot(omit_background=True)))
    photos=[];peak=0;count=0;sway=rig['parameters'].get('sway',{}).get('max',0)
    for hy,by,pitch,roll in itertools.product([-1,0,1],[-1,0,1],[-1,1],[-1,1]):
        pose={**zero,'yaw':hy*rig['parameters']['yaw']['max'],'bodyYaw':by*CASES[name][2],'roll':roll*rig['parameters']['roll']['max'],
              'pitch':pitch*rig['parameters']['pitch']['max'],'bodyPitch':-pitch*CASES[name][3]}
        if is_pink:pose['sway']=by*sway
        observed=actual.evaluate('p=>probePose(p)',pose)
        ideal=[[expect(q,s,m,pose,is_pink) for q in ps] for ps,s in zip(rest,surfaces)]
        peak=max(peak,float(np.max(np.linalg.norm(np.array(observed)-ideal,axis=2))));count+=len(surfaces)*3
        if (hy,by,pitch,roll) in [(-1,1,-1,-1),(1,-1,1,1)]:photos.append(pixels(actual.screenshot(omit_background=True)))
    if peak>.001:print(name,'max',peak,'last residuals',{s['id']:(np.array(a)-b).round(6).tolist() for s,a,b in zip(surfaces,observed,ideal)})
    assert peak<.001 and neutral['max']==0,(name,peak,neutral)
    sheet=Image.new('RGBA',(2*size[0],size[1]))
    for i,img in enumerate(photos):sheet.paste(Image.fromarray(img.astype('uint8')),(i*size[0],0))
    sheet.save(out/(name+'-views.png'))
    for p in pages:p.close()
    return {'character':name,'source':m['source']['sha256'],'headYawPitchRoll':[rig['parameters'][k]['max'] for k in ['yaw','pitch','roll']],
            'bodyYawPitch':CASES[name][2:],'torsoBoneSway':sway,'surfaces':ids,'poses':36,'points':count,'maxSvgError':peak,'neutralPixels':neutral}


def main(out):
    out.mkdir(parents=True,exist_ok=True)
    with TemporaryDirectory() as folder,sync_playwright() as pw,browser_for(pw) as browser:
        rows=[measure(browser,Path(folder),name,out) for name in CASES]
    (out/'head-body.json').write_text(json.dumps(rows,ensure_ascii=False,indent=2)+'\n',encoding='utf8',newline='\n')
    print(rows)
if __name__=='__main__':
    p=argparse.ArgumentParser(description=__doc__);p.add_argument('out',type=Path);main(p.parse_args().out)
