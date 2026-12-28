import {residuals} from './skin-influences.mjs';
import {readRows,weightedCenter,writeRows} from './interop-spine-mesh.mjs';
import {checkPathRule} from './skeleton-path.mjs';
import {cubicLength,cubicSegment} from './cubic-length.mjs';
import {externalId} from './interop-spine-tracks.mjs';

export const pathUnit=(rule,key)=>['percent','proportional'].includes(rule[key+'Mode'])?100:1;
export function pathMix(c){
  return {mixRotate:(c.rotateMix??1)*(c.mix??1),mixX:(c.translateMix??1)*(c.mix??1),
    mixY:(c.translateMixY??c.translateMix??1)*(c.mix??1)};
}
function projectedChain(data,ids){
  return Object.values(data.animations??{}).some(a=>ids.some(id=>{
    const b=a.bones?.[id];
    return b?.scale?.some(k=>k.x<=0||k.y<=0)||b?.scalex?.some(k=>k.value<=0)||b?.scaley?.some(k=>k.value<=0);
  }));
}

function readGuide(part,slot,context,losses){
  const space=context.space(null);
  const {rows,weighted}=readRows(part.vertices,part.vertexCount,slot.bone,context.names,space);
  const vertices=rows.map(r=>weightedCenter(r.ids,r.points,r.weights));
  const guide={vertices,curve:'cubic',endHandles:true,closed:part.closed??false,
    sampling:part.constantSpeed===false?'setup':'sampled',weights:rows.map(r=>r.weights)};
  if(part.lengths)guide.lengths=[...part.lengths];
  const offsets=rows.map((r,i)=>residuals(r.ids,r.points,vertices[i]));
  if(offsets.some(r=>Object.keys(r).length))guide.bindOffsets=offsets;
  if(guide.weights.some(w=>Math.abs(Object.values(w).reduce((a,b)=>a+b,0)-1)>1e-5))
    losses.push(slot.name+' 路径权重已归一化');
  return {guide,space,weighted,rows:rows.map(r=>r.ids)};
}

export function readPath(source,bones,context,losses){
  const {data,layers}=context,skin=layers[0].skin;
  const slot=data.slots?.find(s=>s.name===source.target);
  if(!slot||!bones.has(slot.bone)||!slot.attachment)throw Error('路径需要有默认附件的槽位');
  const part=skin.attachments?.[slot.name]?.[slot.attachment];
  if(part?.type!=='path')throw Error('在基础皮肤中未找到槽位的三次路径');
  if(context.paths.has(slot.name))throw Error('同一槽位引用多条路径约束，请先拆分');
  if(Object.values(data.animations??{}).some(a=>a.slots?.[slot.name]?.attachment?.some(k=>k.name!==slot.attachment))||
     layers.slice(1).some(l=>l.skin.attachments?.[slot.name]?.[slot.attachment]))
    throw Error('动态切换路径附件暂需分开导入');
  const {guide,space,weighted,rows}=readGuide(part,slot,context,losses);
  const {name,positionMode='percent',spacingMode='length',rotateMode='tangent',mixX=1,mixY=mixX,mixRotate=1}=source;
  const rule={type:'path',id:externalId('SpinePath',name),bones:source.bones?.slice(),guide,angleBone:slot.bone,
    positionMode,spacingMode,rotate:rotateMode,fitLast:rotateMode!=='tangent',connect:rotateMode==='chain',
    scaleSpacing:true,angleOffset:-(source.rotation??0),translateMix:mixX,translateMixY:mixY,rotateMix:mixRotate};
  rule.position=(source.position??0)*pathUnit(rule,'position');
  rule.spacing=(source.spacing??0)*pathUnit(rule,'spacing');
  checkPathRule(rule,bones);
  rule.space=projectedChain(data,rule.bones)?'display':'world';
  const info={skinName:skin.name,slot:slot.name,attachment:slot.attachment};
  const mesh={...info,kind:'path',skin:{id:rule.id,target:rule.id,mesh:guide,vertexWeights:guide.weights},space,rows};
  const region=Object.fromEntries(['type','color','name'].filter(k=>part[k]!=null).map(k=>[k,part[k]]));
  const record={...info,region,pathId:rule.id,weighted,influenceOrder:rows};
  return {rule,path:{mesh,record}};
}

function lengthsOf(guide,order){
  const count=order.length/3;
  if(guide.lengths?.length===count)return [...guide.lengths];
  let length=0;
  return Array.from({length:count},(_,i)=>{
    const knots=[1,2,3,4].map(delta=>guide.vertices[order[(3*i+delta)%order.length]]);
    length+=cubicLength(cubicSegment(...knots),.00001).length;
    return length;
  });
}

function exportGuide(c,context,prior,bone){
  const g=c.guide,order=g.vertices.map((_,i)=>i);
  if(!g.endHandles){order.unshift(0);order.push(g.vertices.length-1);}
  const data={...prior?.region,type:'path',vertexCount:order.length,constantSpeed:g.sampling!=='setup',
    closed:!!g.closed,lengths:lengthsOf(g,order)};
  const skin={id:c.id,target:c.id,mesh:g,bindOffsets:g.bindOffsets};
  const rigid=!prior?.weighted&&g.weights?.every(row=>Object.keys(row).length===1&&row[bone]>0);
  if(g.weights&&!rigid)skin.vertexWeights=g.weights;
  else skin.weights={[bone]:1};
  const space=context.space(null);
  return writeRows(skin,bone,prior?.influenceOrder,context,{data,space,order});
}

export function writePath(c,bones,context,losses){
  if(c.guide?.curve!=='cubic')throw Error('请先把 SVG 路径复制为独立三次导向');
  if(c.rotate==='none'||Object.values(c.drivers??{}).some(ds=>ds.length))throw Error('无旋转路径和参数驱动请先烘焙');
  const prior=context.meta?.regions?.find(r=>r.pathId===c.id),slot=prior?.slot??externalId('PathSlot',c.id);
  const bone=c.angleBone??prior?.bone??[...bones.values()].find(b=>!b.parent).id;
  if(prior&&!context.slots.some(s=>s.id===slot&&s.choices[prior.attachment]===prior.target))
    throw Error('路径关联的槽位或附件已变动');
  if(!prior&&context.slots.some(s=>s.id===slot))throw Error('路径槽位名称冲突');
  const attachment=prior?.attachment??c.id,skinName=prior?.skinName??context.meta?.baseSkin??'default';
  const mesh={...exportGuide(c,context,prior,bone),kind:'path',attachment,slot,skinName};
  if(!c.space||c.space==='inherit'||c.guide.sampling!=='sampled'&&c.guide.sampling!=='setup')
    losses.push(c.id+' 导回使用整组路径和外部弧长采样，请核对形状');
  if(!c.guide.weights)losses.push(c.id+' 静止导向导回后随槽位骨移动');
  const entry={target:slot,bones:[...c.bones],positionMode:c.positionMode??'fixed',spacingMode:c.spacingMode??'fixed',
    rotateMode:c.rotate??'tangent',position:(c.position??0)/pathUnit(c,'position'),spacing:(c.spacing??0)/pathUnit(c,'spacing'),
    rotation:-(c.angleOffset??0),...pathMix(c)};
  return {entry,path:{mesh,bone,native:!prior}};
}
