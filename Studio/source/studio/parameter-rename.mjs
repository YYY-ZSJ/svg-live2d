import {setValue} from './change-data.mjs';
import {validParamId} from './parameter-id.mjs';

// These fields hold parameter IDs. Names, user payloads, SVG IDs, source-format IDs and bone IDs are separate namespaces.
const singles=[
  'rig.bone.roll','rig.projection.yaw','rig.projection.pitch','rig.viewControls.*.yaw','rig.viewControls.*.pitch',
  'rig.gazes.*.x','rig.gazes.*.y','rig.occlusion.*.driver','rig.physics.*.driver',
  'rig.parameterDrivers.*.source','rig.parameterDrivers.*.target','rig.physicsGroups.*.strengthParameter',
  'rig.physicsGroups.*.inputs.*.parameter','rig.pendulums.*.input','rig.pendulums.*.mixParameter',
  'rig.pendulums.*.segments.*.output','rig.pendulums.*.segments.*.outputs.*.output','rig.pendulums.*.inputs.*.parameter',
  'rig.bones.*.drivers.*.*.parameter','rig.constraints.*.drivers.*.*.parameter','rig.curves.*.controls.*.drivers.*.parameter',
  'rig.forms.*.axes.*.parameter','rig.outlines.*.axes.*.parameter','rig.viewShapes.*.axes.*.parameter','rig.deformers.*.axes.*.parameter',
  'rig.blendGroups.*.members.*.parameter','rig.partSwitches.*.members.*.parameter','rig.partSwitches.*.members.*.links.*',
  'rig.blendGroups.*.members.*.suppress.*','rig.parameterGroups.*.members.*','viewCorrections.*.parameter',
  'animation.clips.*.performance.parameter',
  ...['eyes','slots','sliders','orders','materials','composites','crossings','sharedEdges'].map(key=>'rig.'+key+'.*.parameter')
];
const dictionaries=[
  'rig.parameters','pose','animation.tracks','animation.clips.*.tracks','animation.clips.*.mix.channels',
  'rig.partSwitches.*.sourceIds','rig.parameterBookmarks.*.values','exposureStudies.*.poses.*','exposureStudies.*.rest',
  'exposures.*.rule.poses.*','exposures.*.rule.rest'
];

function matches(model,pattern,visit){
  const parts=pattern.split('.');
  function scan(value,path){
    if(value==null)return;
    if(path.length===parts.length){visit(value,path);return;}
    const key=parts[path.length];
    if(key==='*'){
      for(const k of Object.keys(value))scan(value[k],[...path,Array.isArray(value)?Number(k):k]);
    }else if(Object.hasOwn(value,key))scan(value[key],[...path,key]);
  }
  scan(model,[]);
}

// Only field values are visited here. Imported names and dictionary keys
// such as motion tracks are not connections to another rig component.
export function visitParameterFields(model,visit){
  for(const pattern of singles)matches(model,pattern,visit);
}

function mapping(parameters,map){
  if(!map||typeof map!=='object'||Array.isArray(map))throw Error('改名需要原 ID 到新 ID 的映射');
  const names=new Map();
  for(const [from,to] of Object.entries(map)){
    if(!Object.hasOwn(parameters,from))throw Error('找不到参数 '+from);
    if(!validParamId(to))throw Error('目标 ID 无效 '+to);
    if(from!==to)names.set(from,to);
  }
  if(!names.size)throw Error('没有要修改的参数 ID');
  const reserved=new Set();
  for(const old of Object.keys(parameters)){
    const id=names.get(old)??old;
    if(reserved.has(id))throw Error('改名后有重复 ID '+id);
    reserved.add(id);
  }
  return names;
}

function parameterAfterRename(source,from,to){
  const p={...source,channel:source.channel??from};
  if(p.channel===to)delete p.channel;
  if(p.label===from)p.label=to;
  return p;
}

export function planParameterRename(model,map){
  const names=mapping(model.rig.parameters,map),deltas=[],references=[];
  function renamed(id,path){
    if(!names.has(id))return id;
    const next=names.get(id);references.push({from:id,to:next,path:path.join('/')});return next;
  }
  visitParameterFields(model,(id,path)=>{
    if(names.has(id))deltas.push(setValue(model,path,renamed(id,path)));
  });
  for(const p of dictionaries)matches(model,p,(obj,path)=>{
    if(!Object.keys(obj).some(k=>names.has(k)))return;
    const pairs=Object.entries(obj).map(([id,v])=>{
      const to=renamed(id,[...path,id]);
      return [to,p==='rig.parameters'&&id!==to?parameterAfterRename(v,id,to):v];
    });
    const value=Object.fromEntries(pairs);
    if(Object.keys(value).length!==pairs.length)throw Error('改名会覆盖已有的引用 '+path.join('/'));
    deltas.push(setValue(model,path,value));
  });
  return {deltas,references};
}
