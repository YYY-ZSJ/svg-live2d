import {pendulumOutputIds} from './pendulum-planar.mjs';

// An exported track can move another parameter via drivers, sliders or a pendulum.
// Keep the first contributing channel so a short report can point back to the clip.
function sources({rig,animation},selected){
  const next=new Map(),roots=new Map();
  const link=(input,output)=>{
    if(!next.has(input))next.set(input,[]);
    next.get(input).push(output);
  };
  for(const d of rig.parameterDrivers??[])link(d.source,d.target);
  // Use one intermediate node per controller instead of linking every input to every output.
  for(const c of rig.pendulums??[]){
    if(c.solver==='planar')for(const i of c.inputs)link(i.parameter,c);
    else link(c.input,c);
    if(c.mixParameter)link(c.mixParameter,c);
    for(const output of pendulumOutputIds([c]))link(c,output);
  }
  for(const s of rig.sliders??[]){
    if(s.mix===0||s.value!=null||s.window&&s.window[0]===s.window[1])continue;
    const clip=animation.clips?.find(c=>c.id===s.clip);
    if(s.parameter)link(s.parameter,s);
    else{
      const bone=rig.bones?.find(b=>b.id===s.bone);
      for(const d of bone?.drivers?.[s.channel]??[])link(d.parameter,s);
    }
    for(const output of Object.keys(clip?.tracks??{}))link(s,output);
  }
  for(const id of selected)roots.set(id,id);
  for(const [id,source] of roots)for(const output of next.get(id)??[])
    if(!roots.has(output))roots.set(output,source);
  return roots;
}

export function outlineLosses(model,selected){
  const forms=model.rig.outlines;
  if(!forms?.length)return [];
  const roots=selected&&sources(model,selected),notes=new Set();
  for(const {target,axes} of forms)for(const {parameter} of axes){
    if(roots&&!roots.has(parameter))continue;
    const source=roots?.get(parameter);
    const via=source&&source!==parameter?'（由 '+source+' 联动）':'';
    notes.add('轮廓 '+target+' · 参数 '+parameter+via+'，SVG 路径控制点绑定未导出，请保留原生工程');
  }
  return [...notes];
}
