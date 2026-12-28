import {visitParameterFields} from './parameter-rename.mjs';
import {pendulumOutputIds} from './pendulum-planar.mjs';
import {sliderOrder} from './animation-slider.mjs';

export const constraintBones=c=>c.bones??[c.bone];
export const staticSlider=s=>s.value!=null||s.window&&s.window[0]===s.window[1];

// Walk writers backwards so an indirectly used slider contributes its
// own source keys. A control bone is read locally before constraints.
function sliderScope(model,property,parameters,issue){
  const {rig}=model,sliders=[],channels=new Map();
  for(const {s,bone,clip} of sliderOrder(model).reverse()){
    if(s.mix===0||!clip.propertyTracks?.some(property)&&!Object.keys(clip.tracks).some(p=>parameters.has(p)))continue;
    sliders.push(s);
    if(staticSlider(s))continue;
    const inputs=new Set();
    if(s.parameter)inputs.add(s.parameter);
    if(bone){
      const names=channels.get(bone.id)??new Set();
      names.add(s.channel);
      if(s.channel.startsWith('scale'))names.add('scale');
      channels.set(bone.id,names);
      for(const d of bone.drivers?.[s.channel]??[])inputs.add(d.parameter);
    }
    extendChannels(rig,inputs);
    for(const id of inputs){
      if(rig.parameters[id]?.repeat)
        throw issue('滑块 '+s.id+' 使用周期参数 '+id,'请先把输入展开为普通参数键，再由滑块设置循环');
      parameters.add(id);
    }
  }
  return {sliders:sliders.reverse(),channels};
}

export function constraintInputs(c){
  const ids=[c.from,c.targetBone,c.angleBone,...constraintBones(c)];
  for(const weights of c.guide?.weights??[])for(const id in weights)if(weights[id]>0)ids.push(id);
  return ids;
}

export function includeAncestors(ids,id,map){
  for(;id!=null&&!ids.has(id);id=map.get(id))ids.add(id);
}

// Exclude unrelated clips and sliders from the sampling clock, but include
// the bones that drive a selected constraint, even through another rule.
function boneClockScope(rig,affected){
  const ids=new Set(),rules=new Set(),map=new Map(rig.bones.map(b=>[b.id,b.parent]));
  for(const id of affected)includeAncestors(ids,id,map);
  for(let n=-1;n!==ids.size;){
    n=ids.size;
    for(const c of rig.constraints??[])if(!rules.has(c)&&constraintBones(c).some(id=>ids.has(id))){
      rules.add(c);
      for(const id of constraintInputs(c))includeAncestors(ids,id,map);
    }
  }
  const bones=rig.bones.filter(b=>ids.has(b.id)),constraints=[...rules],parameters=new Set();
  visitParameterFields({rig:{bones,constraints}},p=>parameters.add(p));
  extendChannels(rig,parameters);
  return {bones,constraints,parameters};
}

function extendChannels(rig,parameters){
  for(let n=-1;n!==parameters.size;){
    n=parameters.size;
    for(const d of rig.parameterDrivers??[])if(parameters.has(d.target))parameters.add(d.source);
    for(const c of rig.pendulums??[])if(pendulumOutputIds([c]).some(id=>parameters.has(id)))
      visitParameterFields({rig:{pendulums:[c]}},p=>parameters.add(p));
  }
}

// The solve still uses the complete source. Only isolate its clock so dense
// attachment keys or inactive clips do not consume the bone sampling budget.
export function boneTiming(model,targets,issue,materials){
  const {rig,animation:a}=model;
  // A material probe can span other bones, linked meshes and parameter
  // driven corrections. Include their clocks without writing those tracks.
  const {bones,constraints,parameters}=boneClockScope(rig,materials?[...targets,...materials.bones]:targets);
  if(materials){
    const {projection,viewControls,physics,physicsGroups,sharedEdges,blendGroups,deformers}=rig;
    const applies=r=>materials.targets.has(r.target);
    visitParameterFields({rig:{projection,viewControls,physics,physicsGroups,sharedEdges,blendGroups,deformers,
      curves:rig.curves?.filter(applies),forms:rig.forms?.filter(applies)}},id=>parameters.add(id));
    extendChannels(rig,parameters);
  }
  const ids=new Set(bones.map(b=>b.id)),rules=new Set(constraints.map(c=>c.id));
  const property=r=>['constraint','path'].includes(r.kind)?rules.has(r.target):
    ids.has(r.target)&&['bone','projection','final'].includes(r.kind)||r.kind==='deform'&&materials?.deforms.has(r.target);
  const {sliders,channels}=sliderScope(model,property,parameters,issue);
  function scope(owner){
    const tracks=Object.fromEntries(Object.entries(owner.tracks).filter(([p])=>parameters.has(p)));
    return {...owner,tracks,propertyTracks:owner.propertyTracks?.filter(r=>property(r)||r.kind==='bone'&&channels.get(r.target)?.has(r.channel))};
  }
  const clips=(a.clips??[]).map(scope).filter(c=>c.propertyTracks?.length||Object.keys(c.tracks).length);
  const used=new Set(clips.map(c=>c.id)),layers=a.layers?.filter(l=>used.has(l.clip));
  return {rig:{...rig,constraints,sliders},animation:{...scope(a),clips,layers}};
}
