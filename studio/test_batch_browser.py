"""逐时刻比较独立 SVG 与共享画布，冻结时钟、布局、事件、穿戴、实时输入。"""
import argparse
import io
import json
import tempfile
from pathlib import Path

import numpy as np
from PIL import Image
from test_source_masks_pixels import eye_pixels, window_pixels, warped_pixels
from benchmark_batch import build_sdk, FLAGS, sync_playwright

ACTION = """function control(actor,action){
  if(action==='wear')actor.wear(['crimson']);
  if(action==='frost')actor.wear(['frost']);
  if(action==='silk')actor.wear(['crimson','scarlet']);
  if(action==='jade')actor.wear(['frost','jade']);
  if(['slash','hurt','draw','lunge'].includes(action))actor.play(1,action);
  if(action==='blink')actor.input('test',{blink:1,gaze:-1,yaw:.7});
  if(action==='smile'){
    actor.input('voice',{open:.8,gazeX:.82,gazeY:-.6,yaw:-.5},{timeout:.42});
    actor.play(2,'smile');
  }
}"""

INIT = """async n=>{
""" + ACTION + """
  const {model,actors,createInstance,gridCell,createBatch}=svgLive2D;
  const starts=Array.isArray(n)?n:null;
  if(starts)n=starts.length;
  document.getElementById('toggle').click();actors.splice(0).forEach(a=>a.dispose());
  document.body.replaceChildren();document.body.style.background='transparent';
  function host(){
    const root=document.createElement('div');
    root.style.cssText='position:fixed;inset:0;display:grid;grid-auto-rows:1fr;grid-template-columns:repeat('+Math.ceil(Math.sqrt(n))+',1fr)';
    document.body.append(root);return root;
  }
  const svg=host(),gpu=host(),batch=await createBatch(model,{host:gpu});
  const events=[[],[]],both=[],errors=[];
  for(let i=0;i<n;i++){
    const push=j=>e=>events[j].push([i,e.name??e.type,e.clip]);
    const a=createInstance(model,{host:svg,onEvent:push(0)}),b=batch.add({rect:gridCell(i,n),onEvent:push(1)});
    both.push([a,b]);for(const actor of [a,b])actor.update(starts?.[i]??i*model.animation.duration/n);
  }
  window.frame=(dt,action)=>{
    for(const [a,b] of both){
      for(const actor of [a,b]){
        control(actor,action);
        actor.update(dt);
      }
      if(svg.style.visibility==='hidden'){
        for(const slot of model.rig.slots??[])for(const target of Object.values(slot.choices)){
          if(getComputedStyle(a.svg.getElementById(target)).visibility!=='hidden')errors.push('hidden '+target);
        }
      }
      const sa=a.observe(),sb=b.observe();
      for(const key of ['bones','activeBones','slotDetails','slotTints','orders','sliders','folded','attachments','contacts','mappings'])
        if(JSON.stringify(sa.modeling[key])!==JSON.stringify(sb.modeling[key]))errors.push(key);
      for(const key of ['pose','landmarks','rootError','tipTravel','physics','gaze'])
        if(JSON.stringify(sa[key])!==JSON.stringify(sb[key]))errors.push(key);
      if(sa.modeling.properties.projection?.axis){
        for(const state of [sa,sb]){
          const {meshes,folded,properties}=state.modeling, scale=properties.projection.axis.scaleX;
          const info=meshes.sleeve.projection;
          if(info.edgeOn!==(scale===0)||info.mirrored!==(scale<0)||folded.sleeve?.length)errors.push('flip');
          if(info.edgeOn&&info.collapsed!==meshes.sleeve.triangles)errors.push('edge');
        }
      }
      if(sa.modeling.attachments.blade?.active){
        const p=a.attachment('blade',{screen:true}).point,q=b.attachment('blade',{screen:true}).point;
        if(Math.hypot(p[0]-q[0],p[1]-q[1])>.1)errors.push('blade');
        const xy=b.toLocal(b.toScreen([175,50]));
        if(Math.hypot(xy[0]-175,xy[1]-50)>1e-6)errors.push('mapping');
      }
    }
    return {stats:batch.render(),events,errors,...starts&&{times:both.map(([a,b])=>[a.time,b.time])}};
  };
  window.show=i=>{svg.style.visibility=i?'hidden':'visible';svg.style.opacity=i?'0':'1';gpu.style.visibility=i?'visible':'hidden';};
  window.done=()=>{batch.dispose();for(const [a] of both)a.dispose();return svg.childElementCount+gpu.childElementCount;};
}"""

STEPS = dict(banner=[(0,''),(.25,''),(.125,''),(.25,''),(.5,''),(.25,''),(.5,''),(.75,''),(.375,'')],
             sleeve=[(0, ''), (.35, ''), (.42, ''), (.73, ''), (.93, ''), (.57, '')],
             projection=[(0,''),(.43,''),(.19,'wear'),(.46,''),(.51,''),(.91,''),(.72,'')],
             elbow=[(0,''),(.5,''),(.4,''),(.6,''),(.7,''),(.8,'')],
             garb=[(0,''),(.25,'silk'),(.35,''),(.18,'jade'),(.45,'wear'),(.37,'silk'),(.4,'')],
             river=[(0,''),(.6,''),(.4,''),(.4,''),(.6,''),(1,''),(.5,'')],
             flip=[(0,''),(.5,''),(.25,''),(.25,''),(.5,''),(.75,''),(.375,'')],
             avatar=[(0, ''), (.42, ''), (.67, ''), (1, 'blink')],
             strike=[(0,''),(.25,''),(.125,''),(.125,''),(.125,''),(.125,''),(.18,'frost')],
             cape=[(0,''),(2,''),(1.65,''),(.35,''),(2.75,''),(1.75,''),(1,'')],
             hair=[(0,''),(.2,''),(.4,''),(.4,''),(.95,''),(.8,''),(.5,'')],
             face=[(0,''),(.25,''),(1,''),(1,''),(.95,''),(.25,''),(.43,'blink')],
             veil=[(0,''),(.25,''),(.7,''),(.45,''),(.6,''),(.3,'')],
             window=[(0,''),(.25,''),(.25,''),(.25,''),(.25,''),(.375,''),(.625,'')],
             gate=[(0,''),(.5,''),(.5,''),(.5,'')],
             resource=[(0,'')]+[(.25,'')]*10,
             cut=[(0,''),(.45,''),(.65,''),(.4,'')],
             slash=[(0, ''),(.16,''),(.08,''),(.08,'frost'),(.1,''),(.08,''),(.18,'')],
             collar=[(0,''),(.375,''),(.425,''),(.8,''),(.45,''),(.55,''),(.55,''),(.85,'')],
             step=[(0,''),(.375,''),(.125,''),(.125,''),(.2,''),(.05,''),(.125,''),(.25,''),(.75,'')],
             dial=[(0,''),(.5,''),(.125,''),(.125,''),(.75,''),(.5,''),(1.25,''),(.25,'')],
             grip=[(0,''),(.8,''),(.6,'draw'),(.6,''),(.5,''),(.32,'lunge'),(.7,''),(.72,'')],
             watch=[(0,''),(.12,'wear'),(.18,'frost'),(.24,'smile'),(.22,'slash'),(.11,''),(.12,'hurt'),(.81,'')],
             game=[(0, ''), (.22, 'wear'), (.18, 'slash'), (.13, ''), (.07, 'hurt'), (.55, '')])

STEPS['flower'] = STEPS['shade'] = [(0,''),(.25,''),(.25,''),(.5,''),(.5,''),(.5,'')]
STEPS['eyes'] = [(0,'')]+[(.125,'')]*16
STEPS['tone'] = STEPS['ink'] = STEPS['trails'] = STEPS['warped'] = STEPS['ratio'] = STEPS['window']
STEPS['turn'] = [(0,'')]+[(delta/45,'') for delta in (11,2,19,21,26,11,12,17,22,14,2,23,23,2,31,34,37,20,20,2,11)]


def premultiplied_png(png):
    px = np.asarray(Image.open(io.BytesIO(png)).convert("RGBA"), dtype=np.int32)
    px[:, :, :3] = (px[:, :, :3] * px[:, :, 3:] + 127) // 255
    return px


def pixel_metrics(diff):
    alpha = diff[:, :, 3]
    return dict(mae=float(diff.mean()), strong=float((diff.max(axis=2)>48).mean()),
                alphaMAE=float(alpha.mean()), alphaStrong=float((alpha>48).mean()))


def compare(page, stem, folder):
    images = []
    for i in range(2):
        page.evaluate('show', i)
        page.evaluate('new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))')
        png = page.screenshot(omit_background=True, animations='allow')
        if folder:
            (folder / f"{stem}-{'gl' if i else 'svg'}.png").write_bytes(png)
        images.append(premultiplied_png(png))
    if stem.startswith('eyes-1-'):
        eye_pixels(int(stem.split('-')[-1]), images)
    if stem.startswith('gate-1-'):
        frame = int(stem.split('-')[-1])
        expected = [[255,0,0],[0,255,0],[0,255,255],[255,0,0]][frame]
        for px in images:
            assert px[382,[210,480,750],3].tolist()==expected
            assert px[158,[210,480,750],3].tolist()==[255]*3
    if stem.startswith('strike-1-'):
        for px in images:
            assert px[[0,-1],:,3].max()==0, '剑尖或刀光触及上下画框'
            assert px[:,[0,-1],3].max()==0, '剑尖或刀光触及左右画框'
    extra = {}
    if stem=='tone-1-2':
        from test_material_browser import expected
        dark=np.array([.1,.12,.06])
        coeff=dict(multiply=[.5,.5,.7],add=[.1,.05,.05],alpha=.5)
        for x,rgb in [(590,[255,255,255]),(732,[32,64,96])]:
            slot=255*dark+rgb*(np.array([.75,.8,.75])-dark)
            target=expected(np.append(slot,255*.8),coeff)
            target[:3]*=target[3]/255
            for px in images:
                assert np.max(abs(px[390,x]-target)) <= 2, (px[390,x],target)
    if stem.startswith('ink-1-'):
        frame = int(stem.split('-')[-1])
        for px in images:
            white, iris = px[390, [590, 732]]
            assert abs(int(white[3])-int(iris[3])) <= 1, (stem,white,iris)
            if frame == 2:
                assert np.max(abs(white-[128]*4)) <= 2, white
                assert np.max(abs(iris-[16,32,48,128])) <= 2, iris
            if frame == 4:
                assert not np.any(px[338:452,565:880])
    if stem.startswith(('window-1-', 'warped-1-')):
        pixels = warped_pixels if stem.startswith('warped-') else window_pixels
        frame = int(stem.split('-')[-1])
        error, area = np.max([pixels(frame, image) for image in images], axis=(0, 1))
        extra = dict(interior=float(error), coverage=float(area))
    return {**pixel_metrics(np.abs(images[0] - images[1])), **extra}


def verify(browser, html, name, n, folder, size=(960, 540), *, steps=None):
    page = browser.new_page(viewport={"width":size[0],"height":size[1]}, device_scale_factor=1)
    page.goto(html.as_uri())
    page.wait_for_function('!!window.svgLive2D')
    page.evaluate(INIT, n)
    frames, stats = [], {}
    for i, step in enumerate(STEPS[name] if steps is None else steps):
        state = page.evaluate('s=>frame(...s)', step)
        assert not state["errors"], (step, state["errors"])
        assert state["events"][0] == state["events"][1]
        stats = state["stats"]
        assert stats["count"] == n and stats["drawCalls"] > 0
        if name == 'eyes':
            assert stats['sharedEyes'] and stats['eyeUploadBytes'] <= 256*n
        frames.append(compare(page, f"{name}-{n}-{i}", folder))
    hits = sum(e[1] == 'hit' for e in state['events'][0])
    if name in ['game', 'watch']:
        assert hits == n, hits
    if name == 'step':
        assert sum(e[1] == '踏板' for e in state['events'][0]) == n
    if name == 'grip':
        assert all(e[1]!='click' for e in state['events'][0])
    assert not page.evaluate('done()')
    page.close()
    worst = {k:max(f[k] for f in frames) for k in frames[0]}
    print(name, n, {k:round(v, 6) for k,v in worst.items()}, flush=True)
    return dict(name=name, count=n, hits=hits, stats=stats, worst=worst, frames=frames)


COUNTS = {key:[1,30] for key in ('turn','banner','sleeve','watch','window','ink','tone','ratio','warped','eyes','trails','resource',
                                 'shade','flower','elbow','garb')}
COUNTS.update(veil=[1,10,30],cut=[1,4,30],projection=[1,10])


def run(path, software=False, capture=False):
    path.parent.mkdir(exist_ok=True, parents=True)
    flags = FLAGS if software else [f for f in FLAGS if f != '--disable-gpu']
    with sync_playwright() as api, api.chromium.launch(channel='chrome', args=flags) as browser, tempfile.TemporaryDirectory() as tmp:
        results=[]
        for name in STEPS:
            html,_=build_sdk(Path(tmp), name)
            if name == 'resource':
                results.append(verify(browser, html, name, 1, None, size=(480, 720)))
            for n in COUNTS.get(name,[1]):
                results.append(verify(browser, html, name, n, path.parent if capture else None))
                path.write_text(json.dumps(results, indent=2), encoding="utf8", newline="\n")
        for result in results:
            w=result["worst"]
            assert w['mae']<2 and w['strong']<.025 and w['alphaStrong']<.01, result['name']


if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("path",type=Path)
    parser.add_argument("--software",action='store_true')
    parser.add_argument("--capture",action='store_true')
    args=parser.parse_args()
    run(args.path,args.software,args.capture)
