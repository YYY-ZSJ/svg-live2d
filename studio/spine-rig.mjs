import {sampleSlot,slotTimelines} from './spine-slot-keys.mjs';
import {writeAtlas} from './spine-atlas.mjs';
import {rigMotionCheck} from './spine-motion-check.mjs';
import {at,invert,mul} from './geometry.mjs';
import {addSpineFiles,keyTime,packageFiles,spineHeader} from './spine-package.mjs';
import {paintParts,partPoints,screen} from './spine-layers.mjs';
import {createBones} from './spine-bones.mjs';
import {createSpineMesh} from './spine-mesh.mjs';

function collectWarnings(model){
  const {rig,animation}=model,warnings=new Set();
  for(const e of rig.eyes)warnings.add(e.surface+' 的眼睑路径与视线裁切使用原画，需要逐帧版保留形状');
  for(const r of [...rig.occlusion,...rig.crossings??[],...rig.attachments?.filter(a=>a.kind==='clip')??[]])
    warnings.add(r.id+' 的动态穿插、局部遮挡或裁切需要逐帧版');
  for(const c of rig.composites??[])warnings.add(c.target+' 的离屏混合需要逐帧版');
  if(rig.slots?.length)warnings.add('换装拆为独立插槽，原有皮肤选择器未迁移');
  if(animation.events?.length||animation.clips?.length)warnings.add('只采样当前主动画，不迁移片段及事件定义');
  warnings.add('骨骼按采样时刻写入关键帧，约束、物理、参数控制及 SVG 路径请在原工程编辑');
  return warnings;
}

function bindPart(part,svg,skeleton,stage,rig){
  const {id,region,skin}=part;
  const node=id?svg.getElementById(id):svg;
  if(!node)throw Error('无法定位部件 '+id);
  const sourceBone=Object.entries(skin?.weights??{}).sort((a,b)=>b[1]-a[1])[0]?.[0];
  const bound=skeleton.native.get(sourceBone);
  const head=rig.bone?.members.some(id=>svg.getElementById(id).contains(node))?skeleton.legacy:null;
  const center=[region.left+region.width/2,region.top-region.height/2];
  const strand=rig.strands.find(s=>s.target===id);
  const pivot=bound?.matrix.slice(4)??(strand?at(mul(stage,part.matrix),strand.root):center);
  const setup=[1,0,0,1,...pivot];
  const bone=skeleton.part('part/'+(id??region.name),bound??head,setup);
  const offset=mul(invert(mul(stage,part.matrix)),setup);
  const placement={x:center[0]-pivot[0],y:center[1]-pivot[1],width:region.width,height:region.height};
  const groups=part.groups.map(g=>({...g,node:svg.getElementById(g.id)}));
  return {...part,groups,svg,node,bone,offset,placement,alpha:[],colors:[]};
}

function bindMesh(part,report,bones,stage,warnings){
  const {region,vertices,skin,id,bone}=part,observed=report.meshes[part.surface??id];
  if(!skin?.mesh||!observed?.surfaceMap){
    if(observed)warnings.add(id+' 的派生曲面只保留仿射运动');
    return;
  }
  try{
    const points=vertices.map(v=>at(stage,v));
    part.mesh=createSpineMesh({skin,region,points,bones,slotBone:bone});
  }catch(error){
    warnings.add(id+' 改用区域贴图：'+error.message);
  }
}

function sampleParts(parts,report,stage,time,world){
  const posed=new Map();
  for(const part of parts){
    const {node,bone,offset,mesh}=part;
    const points=partPoints(part,report.modeling,stage,time);
    if(points)posed.set(part,points);
    const matrix=mesh?bone.matrix:mul(mul(stage,screen(node)),offset);
    world.set(bone.index,matrix);
    if(mesh)mesh.addKey(time,points,world);
    sampleSlot(part,report,time);
  }
  return posed;
}

// Sort the actual drawn siblings after Studio applies order keys. An unnamed static
// run cannot be addressed reliably across the source and the animation documents.
function drawOrderSampler(parts,svg,warnings){
  const nodes=parts.map(p=>svg.getElementById(p.objects[0]??p.id));
  if(nodes.some(n=>!n)||new Set(nodes).size!==nodes.length){
    warnings.add('存在无法定位的绘制组，未迁移动画绘序');
    return;
  }
  const names=new Map(nodes.map((n,i)=>[n,parts[i].region.name]));
  let previous=nodes,order=nodes.map(n=>names.get(n));
  return (time,keys)=>{
    const sorted=[...nodes].sort((a,b)=>a.compareDocumentPosition(b)&Node.DOCUMENT_POSITION_FOLLOWING?-1:1);
    if(sorted.every((n,i)=>n===previous[i]))return order;
    previous=sorted;
    const indices=new Map(sorted.map((n,i)=>[n,i]));
    const offsets=nodes.map((n,i)=>({slot:parts[i].region.name,offset:indices.get(n)-i})).filter(o=>o.offset);
    keys.push({time,offsets});
    order=sorted.map(n=>names.get(n));return order;
  };
}

function assemble(spec,parts,skeleton,warnings,drawOrder){
  const slots=[],attachments={},deforms={},tracks={};
  for(const p of parts){
    const {name}=p.region;
    slots.push({name,bone:p.bone.name,attachment:name});
    attachments[name]={[name]:p.mesh?.attachment??{type:'region',...p.placement}};
    if(p.mesh?.deform.some(k=>k.vertices))deforms[name]={[name]:{deform:p.mesh.deform}};
    if(p.splits)warnings.add(p.id+' 的嵌套网格'+(p.splits.length?'补采 '+p.splits.length+' 个点，':'')+'需核对父网格边界');
    const keys=slotTimelines(p,slots.at(-1));
    if(Object.keys(keys).length)tracks[name]=keys;
    if(p.approximation)warnings.add((p.id??name)+' 的线性材质转为双色，采样色阶最大误差 '+
      p.approximation.error.toFixed(2)+'/255 @ '+p.approximation.time.toFixed(4)+' 秒');
  }
  const first=slots[0].name,last=spec.frames.at(-1);
  tracks[first]={...tracks[first],attachment:[{time:0,name:first},{time:last.time+last.duration,name:first}]};
  const animation={bones:skeleton.timelines(),slots:tracks};
  if(drawOrder.length)animation.drawOrder=drawOrder;
  if(Object.keys(deforms).length)animation.attachments={default:deforms};
  const data={skeleton:spineHeader(spec),bones:skeleton.bones,slots,skins:[{name:'default',attachments}],animations:{animation}};
  const layers=parts.map(p=>({slot:p.region.name,target:p.id,objects:p.objects,bone:p.bone.name,mesh:Boolean(p.mesh),
    ...p.mesh&&{surface:p.surface,splits:p.splits,embedded:p.embedded}}));
  return {data,layers};
}

export async function exportSpineRig(model,frame,options,display,spec,zip,progress){
  const warnings=collectWarnings(model);
  const initial=frame.render(spec.start,undefined,true);
  const layers=await paintParts(model,options,display,zip,warnings,initial.modeling.meshes);
  if(!layers.length)throw Error('画布没有可导出的部件');
  if(layers.length===1&&!model.rig.bones?.length&&!model.rig.bone&&!layers[0].skin&&!model.rig.forms?.length)
    throw Error('未找到可独立编辑的分层或绑定，请先分层或导出逐帧版');
  const stage=[1,0,0,-1,-spec.width/2,spec.height/2];
  const svgToSpine=mul(stage,screen(frame.svg));
  const skeleton=createBones(model.rig,svgToSpine);
  const parts=layers.map(p=>bindPart(p,frame.svg,skeleton,stage,model.rig));
  const drawOrder=[],order=model.rig.orders?.length?drawOrderSampler(parts,frame.svg,warnings):null;
  for(const part of parts)bindMesh(part,initial.modeling,skeleton.native,stage,warnings);
  const check=rigMotionCheck(parts,spec),last=spec.frames.at(-1);
  let lastYield=performance.now();
  for(let i=0;i<=spec.frames.length;i++){
    if(options.signal?.aborted)throw Error('导出已取消');
    const end=i===spec.frames.length;
    const time=end?last.time+last.duration:spec.frames[i].time;
    const sourceTime=end?(options.end??model.animation.duration):spec.start+time;
    const report=i?frame.render(sourceTime,undefined,true):initial;
    const world=skeleton.sample(report);
    const key=end?time:keyTime(time);
    const names=order?.(key,drawOrder);
    const points=sampleParts(parts,report,stage,key,world);
    if(!end)check.sample(i,points,world,names);
    skeleton.key(key,world);
    if(!end&&i+1<spec.frames.length)progress(i+1,spec.frames.length);
    if(performance.now()-lastYield>100){
      await new Promise(resolve=>setTimeout(resolve,0));
      lastYield=performance.now();
    }
  }
  if(options.atlasSize)spec.atlas=await writeAtlas(parts,zip,options);
  const {data,layers:records}=assemble(spec,parts,skeleton,warnings,drawOrder);
  const {image,motionCheck}=await check.finish(frame,data,options,zip);
  const report={motionCheck,layers:records,warnings:[...warnings]};
  await addSpineFiles(zip,packageFiles(data,parts.map(p=>p.region),{...spec,mode:'rig',...report}));
  progress(spec.frames.length,spec.frames.length,{...report,image});
  return zip.finish();
}
