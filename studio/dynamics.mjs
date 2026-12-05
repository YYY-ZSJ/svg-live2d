import {sampleMotion} from './motion-runtime.mjs';
import {rotate,strandMatrix} from './geometry.mjs';
import {physicsHz,springPlayhead} from './dynamics-solver.mjs';
import {bindSpringTransform} from './dynamics-transform.mjs';
import {bindPhysicsInput} from './dynamics-groups.mjs';

function physicsTimeline(model) {
  const cache=new Map();
  function poseAt(t) {
    if (cache.has(t)) return cache.get(t);
    const pose=sampleMotion(model,t);
    if (cache.size>=physicsHz*30) cache.clear();
    cache.set(t,pose);return pose;
  }
  const springs=(model.rig.physics??[]).map(s=>{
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
    return springs.map(({s,input,clock})=>{
      const q=active?null:input.drive(pose)*s.gain;
      const state=active?clock.sample(context.time):{input:q,position:q,velocity:0,offset:0};
      const weight=input.weight(pose);
      return {id:s.id,target:s.target,...state,...(s.group!=null||s.weight!==undefined?{group:s.group??null,weight,unmixedOffset:state.offset}:{}),offset:state.offset*weight};
    });
  }
  return {sample,reset};
}

export function physicsAt(model,time){
  if(!Number.isFinite(time)||time<0||time>model.animation.duration)throw Error('请指定主轴范围内的物理时间');
  return physicsTimeline(model).sample(sampleMotion(model,time),{animation:true,time});
}

export function mountDynamics(svg,model,strands=model.rig.strands??[],bindPhysics) {
  const timeline=physicsTimeline(model),outputs=(model.rig.physics??[]).map(record=>{
    let s=record;
    if (s.anchor==='strand') {
      const strand=strands.find(item=>item.target===s.target);
      if (!strand) throw Error('物理绑定的发束不存在 '+s.target);
      s={...s,root:strand.root,tip:strand.tip};
    }
    const el=svg.getElementById(s.target);
    if (!el) throw Error('惯性目标丢失 '+s.target);
    return {s,apply:bindPhysics?.(s.target)??bindSpringTransform(el)};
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
