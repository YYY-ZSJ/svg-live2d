import {closedLidMatrix} from './geometry.mjs';
import {lidState} from './eyelids.mjs';
import {resolveRest,sourceSpaces} from './binding-anchors.mjs';
import {walk} from './document-read.mjs';

const eyeFor=(model,id)=>model?.rig.eyes?.find(e=>e.members.upper.includes(id));

export function validateLids({ids,lid,front},index,model,invalid){
  if(!lid||typeof lid!=='object'||Array.isArray(lid))invalid('.lid','需要对象');
  for(const k of Object.keys(lid))if(!['minScale','visible','backup'].includes(k))invalid('.lid.'+k,'未识别的睫线检查字段');
  const {minScale,visible=1,backup}=lid;
  if(!Number.isFinite(minScale)||minScale<0||minScale>1)invalid('.lid.minScale','需要 0 至 1 的纵向倍率');
  if(!Number.isSafeInteger(visible)||visible<1)invalid('.lid.visible','需要正整数的贡献像素门槛');
  ids.forEach((id,i)=>{
    if(!eyeFor(model,id))invalid('.ids['+i+']','请用已绑定的上睫绘片，当前为 '+id);
  });
  if(backup===undefined)return;
  if(!Array.isArray(backup)||backup.length!==ids.length||new Set(backup).size!==ids.length)
    invalid('.lid.backup','请按 ids 顺序为每条上睫提供独立的替换绘片');
  const layers=new Set([...ids,...backup]),at=i=>'.lid.backup['+i+']';
  if(front)layers.add(front);
  const replacement=new Map(backup.map((id,i)=>[id,i]));
  for(const [id,i] of replacement)if(typeof id!=='string'||!id||!index.has(id)||id===front||eyeFor(model,id))
    invalid(at(i),'需要独立于原上睫的已有绘片 '+id);
  for(const id of layers)walk(index.get(id),n=>{
    const child=n[1].id,i=replacement.get(id)??replacement.get(child);
    if(i!==undefined&&child!==id&&layers.has(child))invalid(at(i),'替换绘片不能与检查对象相互包含 '+id+' / '+child);
  });
}

// Resolve attached anchors once, in the same local aperture frame as bindEye.
// The signed vertical scale intentionally excludes the mirrored head and parents.
export function bindLids(watch,index,model){
  let spaces;
  return watch.ids.map((id,i)=>{
    const eye=eyeFor(model,id);
    const rest=eye.anchors?resolveRest('eye',eye,index,spaces??=sourceSpaces(model.source.svg)):eye;
    const closed=closedLidMatrix(rest.closedAnchors);
    return {parameter:eye.parameter,closed,backup:watch.lid.backup?.[i]};
  });
}

export function lidReading({minScale,visible=1},{parameter,closed,backup},pose,{id,pixels},other){
  const blink=pose[parameter],scale=lidState({closed,lift:0},blink).upperMatrix[3];
  if(!Number.isFinite(scale))throw Error(id+' 无法核对眼窗参数 '+parameter);
  const lid={parameter,blink,scale,...backup&&{backup,...other}};
  let issue;
  if(backup&&other.coverage<visible){
    issue={code:'lid-gap',id,unit:'px',limit:visible,error:visible-other.coverage};
  }else if(pixels>=visible&&scale<minScale&&(scale<0||!backup||other.backupPixels<visible)){
    issue={code:scale<0?'lid-flip':'lid-thin',id,unit:'ratio',limit:minScale,error:minScale-scale};
  }
  if(issue)Object.assign(issue,{pixels,...lid});
  return {lid,issue};
}

export function summarizeLid(row,item,time,{visible=1}){
  const {backup,coverage,scale}=item.lid,stats=row.lid??={};
  if(backup&&coverage<(stats.coverage??Infinity))Object.assign(stats,{backup,coverage,coverageTime:time});
  if(item.pixels>=visible){
    if(scale<(stats.scale??Infinity))Object.assign(stats,{scale,scaleTime:time});
  }else if(!backup)stats.unverified=(stats.unverified??0)+1;
}
