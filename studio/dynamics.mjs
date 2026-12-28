import {outfitActivation} from './outfit-activation.mjs';
import {sampleMotion,sampleAuthoredMotion,poseEvaluator} from './motion-runtime.mjs';
import {propertySampler} from './property-sampler.mjs';
import {rotate,strandMatrix} from './geometry.mjs';
import {physicsHz,springPlayhead} from './dynamics-solver.mjs';
import {bindSpringTransform} from './dynamics-transform.mjs';
import {bindPhysicsInput} from './dynamics-groups.mjs';

export function physicsTimeline(model) {
  const cache=new Map(),evaluate=poseEvaluator(model);
  const baked=[model.animation,...model.animation.clips??[]].some(c=>c.propertyTracks?.some(r=>r.kind==='spring'));
  const properties=baked?propertySampler(model):null;
  function poseAt(t) {
    if (cache.has(t)) return cache.get(t);
    const pose=evaluate(sampleAuthoredMotion(model,t),{animation:true,time:t});
    if (cache.size>=physicsHz*30) cache.clear();
    cache.set(t,pose);return pose;
  }
  const active=outfitActivation(model.rig).physics;
  const records=(model.rig.physics??[]).filter(s=>active.has(s.id));
  const springs=records.map(s=>{
    const input=bindPhysicsInput(model.rig,s);
    return {s,input,clock:springPlayhead(s,model.animation.duration,t=>input.drive(poseAt(t)))};
  });
  let revision=model.revision;
  function reset() {
    cache.clear();for (const {clock} of springs) clock.reset();revision=model.revision;
  }
  function sample(pose,context={}) {
    if(context.resetPhysics||revision!==model.revision)reset();
    const active=context.animation===true&&Number.isFinite(context.time);
    const overrides=properties?.(active?context.time:undefined,context.live).spring;
    return springs.map(({s,input,clock})=>{
      const rows=overrides?.[s.id],replaced=rows?.some(r=>r.weight===1&&r.mode==='override');
      const q=active&&!replaced?null:input.drive(pose)*s.gain;
      const state=active&&!replaced?clock.sample(context.time):{input:q,position:q,velocity:0,offset:0};
      const weight=input.weight(pose);
      let offset=state.offset*weight;
      for(const row of rows??[])offset+=row.weight*(row.value-(row.mode==='add'?0:offset));
      return {id:s.id,target:s.target,...state,...(s.group!=null||s.weight!==undefined?{group:s.group??null,weight,unmixedOffset:state.offset}:{}),offset};
    });
  }
  return {sample,reset,records};
}

export function physicsAt(model,time){
  if(!Number.isFinite(time)||time<0||time>model.animation.duration)throw Error('请指定主轴范围内的物理时间');
  return physicsTimeline(model).sample(sampleMotion(model,time),{animation:true,time});
}

export function mountDynamics(svg,model,strands=model.rig.strands??[],bindPhysics) {
  const timeline=physicsTimeline(model),outputs=timeline.records.map(record=>{
    let s=record;
    if (s.anchor==='strand') {
      const strand=strands.find(item=>item.target===s.target);
      if (!strand) throw Error('物理绑定的发束不存在 '+s.target);
      s={...s,root:strand.root,tip:strand.tip};
    }
    const bound=bindPhysics?.(s.target);
    if(bound)return {s,apply:bound};
    const el=svg?.getElementById(s.target);
    if (!el) throw Error('惯性目标丢失 '+s.target);
    return {s,apply:bindSpringTransform(el)};
  });
  function draw(pose,context={}) {
    const states=timeline.sample(pose,context);
    outputs.forEach(({s,apply},i)=>{
      const angle=states[i].offset;
      if (Math.abs(angle)<1e-10) apply(null);
      else if (s.kind==='bend') apply(strandMatrix({root:s.root,tip:s.tip,yawGain:1,pitchGain:0},angle,0));
      else apply(rotate(s.root,angle));
    });
    return states;
  }
  draw.reset=timeline.reset;
  return draw;
}
