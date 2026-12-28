import {geometric,markerId,readGeometry} from './interop-spine-geometry.mjs';
import {readMesh} from './interop-spine-mesh.mjs';
import {linkedMesh,readLink} from './interop-spine-links.mjs';
import {externalId} from './interop-spine-tracks.mjs';

const textureFields=['name','path','x','y','rotation','scaleX','scaleY','width','height','color'];
export function regionData(r) {return Object.fromEntries(textureFields.filter(k=>Object.hasOwn(r,k)).map(k=>[k,r[k]]));}

function partFor({target,slot,key,bone},r,context,external,losses){
  if(geometric(r)){
    try{return readGeometry({target,slot,key,bone},r,context,external,losses);}
    catch(e){losses.push(slot+'/'+key+' 几何附件未映射，'+e.message);return null;}
  }
  const record={target,slot,key,bone,region:regionData(r)};
  if(linkedMesh(r))return {record:{...record,...external},link:r};
  const value={id:externalId('SpineSkin',slot,key),target,weights:{[bone]:1}};
  const part={record,command:{op:'skin.set',value}};
  if(r.type==='mesh'){
    try{
      const mesh=readMesh(record,value,context,r,losses);
      Object.assign(record,external);
      part.mesh={...mesh,...external,slot};
    }catch(error){losses.push(slot+'/'+key+' 网格未映射，'+error.message);return null;}
  }else if((r.type??'region')!=='region'){
    losses.push(slot+'/'+key+' '+r.type+' 附件未映射');return null;
  }
  return part;
}

function slotLayer(layer,slot,index,context,losses){
  const parts=new Map(),{skin,map,outfit}=layer;
  for(const [name,r] of Object.entries(skin.attachments?.[slot.name]??{})){
    const key=outfit?externalId('SpineVariant',skin.name,name):name;
    const target=geometric(r)?markerId(slot.name,key):map?.[slot.name]?.[name]??(outfit?null:name);
    if(geometric(r)&&index.has(target))throw Error('几何附件 ID 冲突 '+target);
    if(!target||!geometric(r)&&!index.has(target)){
      losses.push([skin.name,slot.name,name].join('/')+' 缺少已对齐的 SVG 对象映射');continue;
    }
    const external={skinName:skin.name,attachment:name};
    const part=partFor({target,slot:slot.name,key,bone:slot.bone},r,context,external,losses);
    if(part)parts.set(name,part);
  }
  return parts;
}

export function slotParts(layers,slot,index,context,losses){
  const all=new Map(layers.map(l=>[l.skin.name,slotLayer(l,slot,index,context,losses)]));
  const records=[];
  for(const {skin,outfit} of layers){
    for(const [name,part] of all.get(skin.name)){
      if(part.link){
        try{readLink(part,all,context,losses);}
        catch(e){losses.push([skin.name,slot.name,name].join('/')+' '+e.message);continue;}
      }
      records.push({name,outfit,part});
    }
  }
  return records;
}
