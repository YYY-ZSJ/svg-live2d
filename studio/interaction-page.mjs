import {ready} from './release-player.mjs';
import {createInstance} from './web-runtime.mjs';
import {interactionController,appendInteractionEvent} from './interaction-runtime.mjs';

function node(tag,parent,text,className){
  const element=document.createElement(tag);
  if(text)element.textContent=text;
  if(className)element.className=className;
  parent.append(element);
  return element;
}

function referenceActor(stage,model){
  stage.classList.add('compare');
  const panel=node('section',stage);
  const left=node('span',stage,'互动','tag');
  const right=node('span',stage,'原动作','tag reference');
  const actor=createInstance(model,{host:panel,physicsClock:'timeline'});
  return {actor,dispose(){
    actor.dispose();panel.remove();left.remove();right.remove();stage.classList.remove('compare');
  }};
}

function bindPointer(host,control,trigger,signal){
  const point=e=>[e.clientX,e.clientY];
  const move=e=>{if(e.isPrimary)control.move(point(e));};
  host.addEventListener('pointermove',move,{signal});
  host.addEventListener('pointerdown',move,{signal});
  host.addEventListener('pointerup',e=>{
    if(e.isPrimary&&e.pointerType==='touch')control.move(point(e),.45);
  },{signal});
  host.addEventListener('pointerleave',e=>{if(e.isPrimary&&e.pointerType!=='touch')control.leave();},{signal});
  host.addEventListener('pointercancel',control.leave,{signal});
  host.addEventListener('click',e=>{
    const ids=e.composedPath().filter(n=>n instanceof SVGElement&&n.id).map(n=>n.id);
    const name=control.pick(point(e),ids);
    if(name)trigger(name);
  },{signal});
}

function controls(bar,player,profile,control,trigger,signal){
  const reset=new Map();
  for(const action of profile.actions){
    const button=node('button',bar,action.name);
    if(action.hit)button.title='点按 '+action.hit.join(' 或 ');
    button.addEventListener('click',()=>trigger(action.name),{signal});
  }
  for(const [key,{min,max,target}] of Object.entries(profile.inputs)){
    const label=node('label',bar,key),slider=node('input',label);
    slider.type='range';slider.min=min;slider.max=max;slider.step=(max-min)/100;
    slider.defaultValue=player.model.rig.parameters[target].default??Math.min(max,Math.max(min,0));
    slider.addEventListener('input',()=>{
      player.play();
      const hold=.8;
      control.input({[key]:slider.valueAsNumber},hold);
      reset.set(slider,player.actor.elapsed+hold);
    },{signal});
    slider.addEventListener('keydown',event=>event.stopPropagation(),{signal});
  }
  return seeking=>{
    for(const [slider,end] of reset)if(seeking||player.actor.elapsed>=end){
      slider.value=slider.defaultValue;reset.delete(slider);
    }
  };
}

function mount(player,profile){
  const {model,actor}=player,stage=document.getElementById('stage');
  const host=stage.firstElementChild,bar=document.createElement('nav');
  bar.id='interactionBar';bar.setAttribute('aria-label','角色互动');stage.after(bar);
  const control=interactionController(actor,profile),events=[];
  const reference=profile.compare?referenceActor(stage,model):null;
  const marker=profile.point?node('span',stage,'✦','marker'):null;
  const {signal,refreshOutfits}=player.attach(paint);
  const choices=node('div',bar,null,'choices');
  const status=node('output',bar);
  const hint=profile.hint??[profile.pointer&&'拖动视线',profile.actions.some(a=>a.hit)&&'点按角色',
    Object.keys(profile.inputs).length&&'滑杆保持 0.8 秒'].filter(Boolean).join('  ·  ');
  status.textContent=hint||'等待动作';
  function trigger(name){
    player.play();control.trigger(name);refreshOutfits();player.render();status.textContent=name;
  }
  function paint(seeking){
    if(seeking){events.length=0;status.textContent=hint;}
    resetSliders(seeking);
    if(reference){
      const other=reference.actor;
      if(other.loop!==actor.loop)other.setLoop(actor.loop);
      const dt=actor.elapsed-other.elapsed;
      if(seeking||dt<0)other.seek(actor.time);
      else if(dt>0)other.update(dt);
    }
    if(marker){
      const point=actor.attachment(profile.point,{screen:true})?.point;
      marker.hidden=!point;
      if(point)marker.style.transform='translate('+point[0]+'px,'+point[1]+'px) translate(-50%,-50%)';
    }
  }
  const resetSliders=controls(choices,player,profile,control,trigger,signal);
  bindPointer(host,control,trigger,signal);
  stage.addEventListener('motion',({detail})=>{
    appendInteractionEvent(events,detail);
    status.textContent=detail.type+' · '+(detail.name??detail.clip??'');
  },{signal});
  player.interact={...control,trigger,get events(){return structuredClone(events);},
    reference:reference?.actor};
  signal.addEventListener('abort',()=>{
    reference?.dispose();marker?.remove();bar.remove();delete player.interact;
  },{once:true});
  player.render();
}

await ready;
if(window.svgLive2D)mount(window.svgLive2D,JSON.parse(document.getElementById('interaction').textContent));
