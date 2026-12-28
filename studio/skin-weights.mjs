import {brushHits} from './weight-footprint.mjs';
export {brushHits} from './weight-footprint.mjs';

const fraction=v=>Number.isFinite(v)&&v>=0&&v<=1;
const clamp=v=>Math.max(0,Math.min(1,v));
const share=(row,bone)=>Object.hasOwn(row,bone)?row[bone]:0;
const epsilon=1e-12;

export function normalizedWeights(row) {
  const positive=Object.entries(row??{}).filter(([,w])=>w>0),sum=positive.reduce((s,[,w])=>s+w,0);
  return Object.fromEntries(positive.map(([k,w])=>[k,w/sum]));
}
export const vertexWeights=(skin,i)=>skin.vertexWeights?.[i]??skin.weights;
export function lockedAt(skin,bone,i){
  const value=Object.hasOwn(skin.weightLocks??{},bone)?skin.weightLocks[bone]:false;
  return value===true||Array.isArray(value)&&value.includes(i);
}
function heldAt(skin,i){return new Set(Object.keys(skin.weightLocks??{}).filter(id=>lockedAt(skin,id,i)));}

// Locked shares occupy their old fraction of the normalized row. Remaining mass keeps its ratios.
function distribute(prior,desired,held) {
  const frozen=Object.entries(prior).filter(([id])=>held.has(id));
  const budget=clamp(1-frozen.reduce((a,[,w])=>a+w,0)),available=Object.entries(desired).filter(([id,w])=>!held.has(id)&&w>0);
  const total=available.reduce((a,[,w])=>a+w,0);
  if(!total&&budget>epsilon)return null;
  return Object.fromEntries(frozen.concat(budget>epsilon?available.map(([id,w])=>[id,budget*w/total]):[]));
}
export function setInfluence(raw,id,requested,held=new Set(),soft=false) {
  if(!fraction(requested))throw Error('权重必须位于 0 到 1');
  const row=normalizedWeights(raw);
  if(held.has(id)){if(soft)return row;throw Error('骨骼权重已锁定 '+id);}
  const budget=clamp(1-Object.entries(row).reduce((s,[k,w])=>s+(held.has(k)?w:0),0));
  if(requested>budget+epsilon&&!soft)throw Error('请求超过未锁定的份额');
  const amount=Math.min(requested,budget),heldWithTarget=new Set([...held,id]),lockedRow={...row,[id]:amount};
  const result=distribute(lockedRow,row,heldWithTarget);
  if(!result){if(soft)return row;throw Error('请先增加另一根骨的非零权重');}
  return Object.fromEntries(Object.entries(result).filter(([,w])=>w>0));
}
export function weightAt(skin,cmd) {
  if(cmd.vertex==null&&!skin.vertexWeights)return {...skin,weights:setInfluence(skin.weights,cmd.bone,cmd.weight)};
  const update=(row,i)=>{
    try{return setInfluence(row,cmd.bone,cmd.weight,heldAt(skin,i));}
    catch(error){throw Error('顶点 '+i+' '+error.message,{cause:error});}
  };
  if(cmd.vertex==null)return {...skin,vertexWeights:skin.vertexWeights.map(update)};
  if(!Number.isSafeInteger(cmd.vertex)||!skin.mesh?.vertices[cmd.vertex])throw Error('找不到蒙皮顶点');
  const rows=skin.mesh.vertices.map((_,i)=>vertexWeights(skin,i));
  if(!rows[cmd.vertex])throw Error('请先绑定骨骼或按骨距计算权重');
  rows[cmd.vertex]=update(rows[cmd.vertex],cmd.vertex);
  return {...skin,vertexWeights:rows};
}
export function applyAutoWeights(skin,newRows) {
  if(!Object.keys(skin.weightLocks??{}).length)return newRows;
  return newRows.map((row,i)=>{
    const held=heldAt(skin,i);if(!held.size)return row;
    const prior=normalizedWeights(vertexWeights(skin,i));
    return distribute(prior,row,held)??prior;
  });
}

function validIds(vertices,ids) {
  if(!vertices||!Array.isArray(ids)||!ids.length||ids.some(i=>!Number.isSafeInteger(i)||i<0||i>=vertices.length)||new Set(ids).size!==ids.length)
    throw Error('请指定网格上存在且不重复的顶点');
}
export function checkLocks(skin,boneIds) {
  const locks=skin.weightLocks;if(locks==null)return;
  if(!skin.mesh||Array.isArray(locks)||typeof locks!=='object')throw Error('权重锁需要蒙皮网格');
  for(const [id,value] of Object.entries(locks)){
    if(!boneIds.has(id))throw Error('锁引用的骨骼不存在 '+id);
    if(value!==true)validIds(skin.mesh.vertices,value);
  }
}
export function lockWeights(skin,cmd) {
  if(!skin.mesh||typeof cmd.locked!=='boolean')throw Error('需要网格与 locked 布尔值');
  const locks=new Map(Object.entries(skin.weightLocks??{})),n=skin.mesh.vertices.length;
  if(cmd.vertices==null){if(cmd.locked)locks.set(cmd.bone,true);else locks.delete(cmd.bone);}
  else{
    validIds(skin.mesh.vertices,cmd.vertices);const active=new Set(skin.mesh.vertices.map((_,i)=>i).filter(i=>lockedAt(skin,cmd.bone,i)));
    for(const i of cmd.vertices){if(cmd.locked)active.add(i);else active.delete(i);}
    if(!active.size)locks.delete(cmd.bone);
    else locks.set(cmd.bone,active.size===n?true:[...active].sort((a,b)=>a-b));
  }
  const out={...skin};if(locks.size)out.weightLocks=Object.fromEntries(locks);else delete out.weightLocks;
  return out;
}

function smoothInfluences(mesh,rows,bone){
  const neighbours=rows.map(()=>new Set());
  for(const tri of mesh.triangles)for(const i of tri)for(const j of tri)if(i!==j)neighbours[i].add(j);
  const before=rows.map(row=>share(normalizedWeights(row),bone));
  return neighbours.map((ids,i)=>ids.size?[...ids].reduce((s,j)=>s+before[j],0)/ids.size:before[i]);
}

export function strokeWeights(skin,cmd,vertices,pins){
  if(!skin.mesh)throw Error('权重笔刷需要网格');
  return paintInfluences(skin,cmd,brushHits(vertices,cmd.path,cmd.radius,cmd.falloff,cmd),pins);
}

export function brushWeights(skin,cmd,pins) {
  const next=strokeWeights(skin,cmd,skin.mesh?.vertices,pins);
  if(!next)throw Error('本笔没有改变权重，请检查范围、锁和可重新分配的骨权重');
  return next;
}
export function paintInfluences(skin,cmd,hits,pins){
  if(cmd.keepPins!==undefined&&typeof cmd.keepPins!=='boolean')throw Error('固定边保护需要布尔值');
  const mode=cmd.mode??'set',strength=cmd.strength??1;
  if(!['set','add','subtract','smooth','prune'].includes(mode)||!fraction(cmd.weight)||!fraction(strength)||!strength)throw Error('笔刷模式、权重或力度无效');
  const rows=skin.mesh.vertices.map((_,i)=>vertexWeights(skin,i));
  const smooth=mode==='smooth'?smoothInfluences(skin.mesh,rows,cmd.bone):null;
  let changed=false;
  for(const [i,coverage] of hits){
    if(pins?.has(i)||lockedAt(skin,cmd.bone,i))continue;
    if(!rows[i])throw Error('请先绑定骨骼或按骨距计算权重');
    const row=normalizedWeights(rows[i]),old=share(row,cmd.bone);
    let amount=mode==='set'?cmd.weight-old:(mode==='add'?cmd.weight:-cmd.weight);
    if(smooth)amount=smooth[i]-old;
    if(mode==='prune')amount=old<cmd.weight?-old:0;
    const next=setInfluence(row,cmd.bone,clamp(old+amount*coverage*strength),heldAt(skin,i),true);
    if(Math.abs(share(next,cmd.bone)-old)>epsilon){rows[i]=next;changed=true;}
  }
  return changed?{...skin,vertexWeights:rows}:null;
}

export function protectLocks(before,after) {
  if(!Object.keys(before.weightLocks??{}).length)return;
  if(before.mesh.vertices.length!==after.mesh?.vertices.length||
      JSON.stringify(before.mesh.triangles)!==JSON.stringify(after.mesh.triangles))throw Error('请先解锁顶点再替换网格拓扑');
  for(const bone of Object.keys(before.weightLocks)){
    for(let i=0;i<before.mesh.vertices.length;i++)if(lockedAt(before,bone,i)){
      const a=share(normalizedWeights(vertexWeights(before,i)),bone),b=share(normalizedWeights(vertexWeights(after,i)),bone);
      if(!lockedAt(after,bone,i)||Math.abs(a-b)>epsilon)throw Error('请先解锁对应的骨权重 '+bone);
    }
  }
}
