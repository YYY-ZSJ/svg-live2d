import {at,invert,mul} from './geometry.mjs';
import {addSpineFiles,keyTime,packageFiles,spineHeader} from './spine-package.mjs';
import {paintParts,screen} from './spine-layers.mjs';
import {createBones} from './spine-bones.mjs';
import {createSpineMesh} from './spine-mesh.mjs';

function collectWarnings(model){
  const {rig,animation}=model,warnings=new Set();
  if(rig.eyes.length||rig.gazes?.length)warnings.add('眼睑路径、视线裁切使用原画，未重建逐帧形状');
  if(rig.occlusion.length||rig.crossings?.length||rig.attachments?.some(a=>a.kind==='clip'))warnings.add('动态穿插、局部遮挡与裁切可能不同');
  if(rig.materials?.length||animation.materials?.length)warnings.add('贴图保留原画色，动态材质没有转换');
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
  return {...part,node,bone,offset,placement,alpha:[]};
}

function bindMesh(part,report,bones,stage,warnings){
  const {region,vertices,skin,id,bone}=part,observed=report.meshes[id];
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

function sampleParts(parts,report,stage,svgToSpine,time,world){
  for(const part of parts){
    const {node,id,bone,offset,mesh}=part;
    const map=report.meshes[id]?.surfaceMap;
    const matrix=mesh?bone.matrix:mul(mul(stage,screen(node)),offset);
    world.set(bone.index,matrix);
    if(mesh)mesh.addKey(time,map.svg.map(v=>at(svgToSpine,v)),world);
    const css=getComputedStyle(node);
    const hidden=css.display==='none'||css.visibility==='hidden';
    const opacity=part.opacity>0?Number(css.opacity)/part.opacity:1;
    if(part.alpha.length&&part.hidden!==hidden)part.alpha.at(-1).curve='stepped';
    part.hidden=hidden;
    part.alpha.push({time,value:hidden?0:Math.min(1,opacity)});
  }
}

// Sort the actual drawn siblings after Studio applies order keys. An unnamed static
// run cannot be addressed reliably across the source and the animation documents.
function drawOrderSampler(parts,svg,warnings){
  const nodes=parts.map(p=>svg.getElementById(p.objects[0]??p.id));
  if(nodes.some(n=>!n)||new Set(nodes).size!==nodes.length){
    warnings.add('存在无法定位的绘制组，未迁移动画绘序');
    return;
  }
  let previous=nodes;
  return (time,keys)=>{
    const sorted=[...nodes].sort((a,b)=>a.compareDocumentPosition(b)&Node.DOCUMENT_POSITION_FOLLOWING?-1:1);
    if(sorted.every((n,i)=>n===previous[i]))return;
    previous=sorted;
    const indices=new Map(sorted.map((n,i)=>[n,i]));
    const offsets=nodes.map((n,i)=>({slot:parts[i].region.name,offset:indices.get(n)-i})).filter(o=>o.offset);
    keys.push({time,offsets});
  };
}

function assemble(spec,parts,skeleton,warnings,drawOrder){
  const slots=[],attachments={},deforms={},tracks={};
  for(const p of parts){
    const {name}=p.region;
    slots.push({name,bone:p.bone.name,attachment:name});
    attachments[name]={[name]:p.mesh?.attachment??{type:'region',...p.placement}};
    if(p.mesh?.deform.some(k=>k.vertices))deforms[name]={[name]:{deform:p.mesh.deform}};
    if(p.alpha.some(k=>k.value!==1))tracks[name]={alpha:p.alpha};
  }
  const first=slots[0].name,last=spec.frames.at(-1);
  tracks[first]={...tracks[first],attachment:[{time:0,name:first},{time:last.time+last.duration,name:first}]};
  const animation={bones:skeleton.timelines(),slots:tracks};
  if(drawOrder.length)animation.drawOrder=drawOrder;
  if(Object.keys(deforms).length)animation.attachments={default:deforms};
  const data={skeleton:spineHeader(spec),bones:skeleton.bones,slots,skins:[{name:'default',attachments}],animations:{animation}};
  const layers=parts.map(p=>({slot:p.region.name,target:p.id,objects:p.objects,bone:p.bone.name,mesh:Boolean(p.mesh)}));
  return packageFiles(data,parts.map(p=>p.region),{...spec,mode:'rig',layers,warnings:[...warnings]});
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
  const last=spec.frames.at(-1);
  let lastYield=performance.now();
  for(let i=0;i<=spec.frames.length;i++){
    if(options.signal?.aborted)throw Error('导出已取消');
    const end=i===spec.frames.length;
    const time=end?last.time+last.duration:spec.frames[i].time;
    const sourceTime=end?(options.end??model.animation.duration):spec.start+time;
    const report=i?frame.render(sourceTime,undefined,true):initial;
    const world=skeleton.sample(report);
    const key=end?time:keyTime(time);
    order?.(key,drawOrder);
    sampleParts(parts,report.modeling,stage,svgToSpine,key,world);
    skeleton.key(key,world);
    if(!end)progress(i+1,spec.frames.length);
    if(performance.now()-lastYield>100){
      await new Promise(resolve=>setTimeout(resolve,0));
      lastYield=performance.now();
    }
  }
  await addSpineFiles(zip,assemble(spec,parts,skeleton,warnings,drawOrder));
  return zip.finish();
}
