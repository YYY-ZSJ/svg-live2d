import {selectBones} from './interop-spine-outfits.mjs';
import {orderedBones} from './skeleton.mjs';
import {checkAffineChannels,degrees,keepsLength} from './skeleton-transform.mjs';
import {rad} from './geometry.mjs';

// Earlier 4.2 readers use "transform", later readers use "inherit".
const inheritance={normal:'normal',translation:'onlyTranslation',direction:'noScale',
  directionUpright:'noScaleOrReflection',worldStretch:'noRotationOrReflection'};
const modeNames=new Map(Object.entries(inheritance).map(([key,name])=>[name.toLowerCase(),key]));

function readSetup(b,origin,axes) {
  const {rotation=0,shearX=0,shearY=0,scaleX=1,scaleY=1,length=0,x=0,y=0}=b;
  if(![x,y,length,rotation,shearX,shearY,scaleX,scaleY].every(Number.isFinite)||length<0)throw Error('骨骼设置姿态数值无效');
  const inherit=modeNames.get((b.inherit??b.transform??'normal').toLowerCase());
  if(!inherit)throw Error('不支持此继承方式');
  const [ox,oy]=b.parent?[0,0]:origin;
  const native={id:b.id,x:ox+x,y:oy-y,angle:-(rotation+shearX),length:length||1};
  if(b.parent!=null)native.parent=b.parent;
  if(inherit!=='normal')native.inherit=inherit;
  if(shearX&&keepsLength(inherit))native.directionOffset=-shearX;
  // Spine rotates the two axes independently. Studio stores an upper triangular shear.
  const diff=shearY-shearX,shear=degrees(Math.atan(Math.tan(rad(diff))));
  const sy=scaleY*Math.cos(rad(diff)),phase=Math.round((diff-shear)/180)*180;
  if(scaleX!==1)native.scaleX=scaleX;
  if(sy!==1)native.scaleY=sy;
  if(shear)native.shear=shear;
  if(shearX||phase)axes[b.id]={shearX,phase};
  return native;
}

export function readBones(data,origin,losses,layers) {
  if(!Array.isArray(data.bones)||!data.bones.length)throw Error('Spine 数据缺少骨骼');
  const ids=new Set();
  const ordered=orderedBones(data.bones.map(b=>{
    if(typeof b.name!=='string'||!b.name||ids.has(b.name))throw Error('骨骼名称为空或重复');
    ids.add(b.name);return {...b,id:b.name};
  }));
  const selected=selectBones(data,layers,losses);
  const byBone=new Map(),zero=[],area=new Map(),axes=Object.create(null);
  for(const b of ordered)try{
    if(b.skin&&!selected.has(b.id))throw Error('没有选中的衣装启用该骨骼');
    if(b.parent&&!byBone.has(b.parent))throw Error('上级骨骼未导入');
    const native=readSetup(b,origin,axes);
    area.set(b.id,checkAffineChannels(native,{},area.get(b.parent)));
    if(!b.length)zero.push(b.id);
    byBone.set(b.id,native);
  }catch(error){losses.push(b.id+' '+error.message+'，略过此骨链');}
  return {byBone,zero,axes};
}

export function writeBones(rig,meta,origin,losses){
  return orderedBones(rig.bones??[]).map(b=>{
    for(const channel of ['scaleX','scaleY','shear']){
      for(const driver of b.drivers?.[channel]??[])losses.push(b.id+'/'+channel+' 的驱动 '+driver.parameter+' 暂未转换');
    }
    const [x,y]=b.parent?[0,0]:origin;
    const {shearX:prior=0,phase=0}=meta?.axes?.[b.id]??{},diff=(b.shear??0)+phase;
    const shearX=keepsLength(b.inherit)?-(b.directionOffset??0):prior;
    const bone={name:b.id,x:b.x-x,y:y-b.y,rotation:-b.angle-shearX,length:meta?.zero?.includes(b.id)&&b.length===1?0:b.length};
    if(b.parent!=null)bone.parent=b.parent;
    if(b.inherit&&b.inherit!=='normal'){
      const mode=inheritance[b.inherit];
      if(mode)Object.assign(bone,{inherit:mode,transform:mode});
      else losses.push(b.id+'/inherit 的原生继承暂未转换');
    }
    if(shearX)bone.shearX=shearX;
    if(diff+shearX)bone.shearY=diff+shearX;
    if((b.scaleX??1)!==1)bone.scaleX=b.scaleX;
    const sy=(b.scaleY??1)/Math.cos(rad(diff));
    if(Math.abs(sy-1)>1e-14)bone.scaleY=sy;
    return bone;
  });
}
