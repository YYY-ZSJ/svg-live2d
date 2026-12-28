"""Phaser 3 真场景坐标、纹理、打断和清理。只打开本地演示页。"""
import argparse
import json
import io
import math
from pathlib import Path

from PIL import Image
import numpy as np
from benchmark_batch import FLAGS, sync_playwright


EXERCISE = """async ()=>{
  const {scene,pool}=scoutView;
  const baseline=scene.events.listenerCount('update');
  const again=await scene.studio.open('scout.atlas',{key:'test',capacity:2,autoUpdate:false});
  const hits=[],a=again.add({onEvent:event=>{if(event.name==='hit')hits.push(event);}}),b=again.add();
  const fail=why=>{throw Error(why);};
  try{again.add();fail('容量应拒绝');}catch(e){if(!e.message.includes('达到容量'))throw e;}
  for(let i=0;i<5;i++){
    a.actor.wear(['crimson','frost']);
    again.update(.06);
    const rig=a.actor.observe().modeling;
    if(rig.slots.weapon!=='ice'||!rig.activeBones.includes('cloth3'))fail('换装');
    a.actor.wear([]);again.update(.03);
    if(a.actor.observe().modeling.activeBones.includes('cloth1'))fail('卸装');
  }
  function run(time){
    a.actor.play(1,'slash');again.update(time);
    const pose=a.actor.observe().modeling;
    if(pose.slotTints[pose.slots.trail][6]<.8)fail('刀光');
    a.actor.play(1,'hurt',{mix:.03});again.update(.07);
    const hurt=a.actor.observe().modeling;
    if(hurt.slotTints.helmet[3]<.35)fail('双色');
    if(JSON.stringify(hurt.bones.front)!==JSON.stringify(b.actor.observe().modeling.bones.front))fail('腿相位');
    again.update(.42);
  }
  run(.30);if(hits.length)fail('提前命中');
  run(.32);if(hits.length!==1)fail('命中次数');
  b.object.setActive(false);const paused=b.actor.elapsed;again.update(.1);
  if(b.actor.elapsed!==paused)fail('停用实例');
  b.object.destroy();if(again.count!==1)fail('释放角色');
  for(let i=0;i<20;i++){const next=again.add();again.update(.01);next.object.destroy();}
  const stats=again.stats;
  again.dispose();again.dispose();
  if(scene.textures.exists('test')||scene.events.listenerCount('update')!==baseline)fail('残留');
  if(again.count)fail('旧实例未释放');
  return {hits:hits.length,stats,active:pool.count};
}"""

MARKER = """async fit=>{
  const {loadModel}=await import('studio/web-runtime.mjs');
  const {scene,pool}=scoutView,model=structuredClone(pool.model);
  for(const obj of scene.children.list)obj.setVisible(false);
  document.getElementById('tip').style.visibility='hidden';
  if(fit)model.source.svg[1].preserveAspectRatio=fit;
  const helmet=model.source.svg.find(n=>n[1]?.id==='helmet');
  helmet.push(['circle',{cx:'150',cy:'70',r:'5',fill:'#ff00ff'}]);
  model.rig.attachments.push({id:'dot',kind:'point',bone:'torso',point:[10,-73]});
  const check=await scene.studio.open({model:loadModel(model)},{key:'dot-test',width:fit?816:720,height:600,autoUpdate:false});
  const {object,actor}=check.add({x:475,y:285,width:394,height:328});
  check.update(.1);
  window.dot={check,object,actor,scene};
}"""

TRANSFORM = """async i=>{
  const {scene:s,object:o,actor:a,check}=dot,c=s.cameras.main;
  if(i===1)o.setFlipX(true).setOrigin(.39,.6).setAngle(-15);
  if(i===2){c.setZoom(1.18).setScroll(38,-7);o.setScrollFactor(.7,.6).setFlipY(true);}
  if(i===3){
    const group=s.add.container(447,262).setAngle(18).setScale(.82,1.14);
    o.setPosition(-2,-5);group.add(o);c.setRotation(.09);
  }
  check.update(.025);
  await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));
  const p=a.attachment('dot',{screen:true}).point;
  const q=a.toLocal(p),r=a.attachment('dot').point;
  return {p,inverse:Math.hypot(q[0]-r[0],q[1]-r[1]),hits:a.hitTest(p)};
}"""


def check_paints(page):
    points=page.evaluate("""()=>{
      const a=dot.actor,[x,y]=a.attachment('dot').point;
      return [[165,62],[165,81],[179,109],[210,111]].map(([u,v])=>a.toScreen([x+u-150,y+v-70]));
    }""")
    image=Image.open(io.BytesIO(page.screenshot())).convert('RGB')
    colors=[image.getpixel((int(x),int(y))) for x,y in points]
    top,lower,inside,outside=colors
    assert top[0]>lower[0]+10 and inside[0]<40 and outside[0]>180,colors
    return colors


def pixels(page):
    frame=np.asarray(Image.open(io.BytesIO(page.screenshot())).convert('RGB'))
    red,green,blue=frame.transpose(2,0,1)
    y,x=np.where((red>222)&(blue>222)&(green<35))
    return x,y


def check_marker(page, engine, fit):
    page.evaluate(MARKER,fit)
    measurements=[]
    for i in range(4):
        sample=page.evaluate(TRANSFORM,i)
        if not i:
            colors=check_paints(page)
        x,y=pixels(page)
        assert len(x)>14,(engine,fit,i,len(x),sample)
        center=[float(x.mean()+.5),float(y.mean()+.5)]
        distance=math.dist(center,sample['p'])
        measurements.append(dict(sample,fit=fit,center=center,pixels=len(x),distance=distance))
        assert distance<1.2 and sample['inverse']<1e-5 and 'helmet' in sample['hits'],measurements[-1]
    return measurements,colors


def check(browser, html, engine, out):
    page=browser.new_page(viewport={'width':1180,'height':820},device_scale_factor=1, offline=True)
    errors=[]
    page.on('pageerror',lambda e:errors.append(str(e)[:240]))
    page.on('request',lambda r:errors.append(r.url) if r.url.startswith(('http:','https:')) else None)
    page.goto(html.as_uri()+'?engine='+engine)
    page.wait_for_function('!!window.scoutView')
    status=page.locator('#mode').text_content()
    assert page.evaluate('!!scoutView.pool?.stats.prebuilt'),status
    assert page.evaluate('!!scoutView.scene.game.renderer.gl')==(engine=='webgl'),status
    page.click('#allies')
    page.keyboard.press('l')
    page.keyboard.press('i')
    page.wait_for_function("scoutView.pool.stats.count===3&&scout.observe().modeling.slots.weapon==='ice'")
    page.keyboard.press('j')
    page.wait_for_function("document.querySelector('output').textContent.includes('1')")
    page.screenshot(path=out/f'{engine}.png')
    result=page.evaluate(EXERCISE)
    assert result['active']==3
    page.click('#allies')
    page.wait_for_function('scoutView.pool.stats.count===1')
    measurements,colors=check_marker(page,engine,None)
    for fit in ('none','xMaxYMin meet','xMinYMax slice'):
        page.evaluate("""() => {
          const c=dot.scene.cameras.main;
          dot.check.dispose();c.setZoom(1).setScroll(0,0).setRotation(0);
        }""")
        extra,_=check_marker(page,engine,fit)
        measurements.extend(extra)
    page.evaluate("""() => {
      const s=dot.scene,c=s.cameras.main;
      s.add.rectangle(c.midPoint.x,c.midPoint.y,1800,1400,0x224466).setDepth(9);
    }""")
    page.wait_for_function('new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r(true))))')
    assert len(pixels(page)[0])==0
    page.evaluate('dot.scene.scene.stop()')
    page.wait_for_function("!dot.scene.textures.exists('dot-test')&&!dot.scene.textures.exists('knights')")
    assert not errors,errors
    page.close()
    print(status,'max',max(m['distance'] for m in measurements),flush=True)
    return dict(renderer=status,measurements=measurements,colors=colors,**result)


if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('html',type=Path)
    parser.add_argument('out',type=Path)
    parser.add_argument('--software',action='store_true')
    parser.add_argument('--engines',nargs='+',default=['webgl','canvas'])
    args=parser.parse_args()
    args.out.mkdir(parents=True,exist_ok=True)
    flags=FLAGS if args.software else [f for f in FLAGS if f!='--disable-gpu']
    with sync_playwright() as api,api.chromium.launch(channel='chrome',args=flags) as browser:
        report=dict(chrome=browser.version,checks=[])
        for engine in args.engines:
            report['checks'].append(check(browser,args.html.resolve(),engine,args.out))
            (args.out/'summary.json').write_text(json.dumps(report,ensure_ascii=False,indent=2),encoding='utf8',newline='\n')
