import {sampleMotion} from './motion-runtime.mjs';
import {rotate,strandMatrix} from './geometry.mjs';
import {physicsHz,springPlayhead} from './dynamics-solver.mjs';
import {bindSpringTransform} from './dynamics-transform.mjs';

export function mountDynamics(svg,model,strands=model.rig.strands??[],bindPhysics) {
  const cache=new Map();
  function poseAt(t) {
    if (cache.has(t)) return cache.get(t);
    const pose=sampleMotion(model,t);
    if (cache.size>=physicsHz*30) cache.clear();
    cache.set(t,pose);return pose;
  }
  const springs=(model.rig.physics??[]).map(record=>{
    let s=record;
    if (s.anchor==='strand') {
      const strand=strands.find(item=>item.target===s.target);
      if (!strand) throw Error('物理绑定的发束不存在 '+s.target);
      s={...s,root:strand.root,tip:strand.tip};
    }
    const el=svg.getElementById(s.target);
    if (!el) throw Error('惯性目标丢失 '+s.target);
    return {s,apply:bindPhysics?.(s.target)??bindSpringTransform(el),clock:springPlayhead(s,model.animation.duration,t=>poseAt(t)[s.driver])};
  });
  let revision=model.revision;
  function reset() {
    cache.clear();for (const {clock} of springs) clock.reset();revision=model.revision;
  }
  function draw(pose,context={}) {
    if (context.resetPhysics || revision!==model.revision) reset();
    const active=context.animation===true && Number.isFinite(context.time);
    return springs.map(({s,apply,clock})=>{
      const input=pose[s.driver]*s.gain;
      const state=active?clock.sample(context.time):{input,position:input,velocity:0,offset:0};
      const angle=state.offset;
      if (Math.abs(angle)<1e-10) apply(null);
      else if (s.kind==='bend') apply(strandMatrix({root:s.root,tip:s.tip,yawGain:1,pitchGain:0},angle,0));
      else apply(rotate(s.root,angle));
      return {id:s.id,target:s.target,...state};
    });
  }
  draw.reset=reset;
  return draw;
}
