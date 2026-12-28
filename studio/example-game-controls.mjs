const get=id=>document.getElementById(id);
const clamp=x=>Math.max(-1,Math.min(1,x));

function watchFace(actor,signal){
  const host=get('game');
  host.addEventListener('pointermove',e=>{
    const [x,y]=actor.toLocal([e.clientX,e.clientY]);
    actor.input('pointer',{gazeX:clamp((x-176)/92),gazeY:clamp((y-108)/75)},{smoothing:.06});
  },{signal});
  host.addEventListener('pointerleave',()=>actor.release('pointer'),{signal});
  host.addEventListener('click',e=>{
    if(actor.hitTest([e.clientX,e.clientY]).includes('helmet'))actor.play(2,'smile');
  },{signal});
  const talk=get('talk');
  let speaking=false;
  talk.onclick=()=>{
    speaking=!speaking;talk.setAttribute('aria-pressed',String(speaking));
    if(!speaking)actor.release('sample');
  };
  return ()=>{
    if(!speaking)return;
    const t=actor.elapsed;
    const open=Math.max(0,Math.sin(9*t)*.82+.28)*(.55+.45*Math.abs(Math.sin(17*t)));
    actor.input('sample',{yaw:Math.sin(t*3)*.9,open:Math.min(1,open)},{timeout:.2,smoothing:.04});
  };
}

export function gameControls(scene,actor){
  const events=new AbortController(),{signal}=events;
  const voice=watchFace(actor,signal),host=get('game'),tip=get('tip');
  let worn=false,frost=false,armed=true;
  actor.setMix('slash','hurt',.06);
  const action=id=>actor.play(1,id,{mask:['arm','torso','helmet','trail','guard'],mix:.055});
  get('slash').onclick=()=>action('slash');get('hurt').onclick=()=>action('hurt');
  function wear(){
    actor.wear([worn&&'crimson',armed&&(frost?'frost':'steel')].filter(Boolean));
    get('slash').disabled=get('blade').disabled=!armed;
    get('sheath').textContent=armed?'收剑　U':'拔剑　U';
    get('blade').textContent=frost?'换回金刃　I':'换刃　I';
    get('cape').textContent=worn?'卸下披风　L':'穿上披风　L';
  }
  get('blade').onclick=()=>{frost=!frost;wear();};
  get('cape').onclick=()=>{worn=!worn;wear();};
  get('sheath').onclick=()=>{
    if(armed)actor.clear(1);
    armed=!armed;wear();
  };
  get('mirror').onclick=()=>{
    const mirrored=host.classList.toggle('mirrored');
    get('mirror').setAttribute('aria-pressed',String(mirrored));
  };
  window.addEventListener('keydown',e=>{
    if(e.repeat||e.ctrlKey||e.altKey||e.metaKey)return;
    const id={KeyJ:'slash',KeyK:'hurt',KeyL:'cape',KeyI:'blade',KeyU:'sheath',KeyV:'talk',KeyF:'mirror'}[e.code];
    if(id)get(id).click();
  },{signal});
  scene.events.once('shutdown',()=>{
    events.abort();
    for(const b of document.querySelectorAll('nav button'))b.onclick=null;
  });
  return ()=>{
    voice();
    const blade=actor.attachment('blade',{screen:true});
    tip.hidden=!blade;
    if(blade){
      tip.style.left=blade.point[0]+'px';tip.style.top=blade.point[1]+'px';
    }
  };
}
