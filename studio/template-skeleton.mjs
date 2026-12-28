import {invert,mul,unit} from './geometry.mjs';
import {restBoneFrames} from './skeleton.mjs';
import {affineDefaults,boneChannels,relativeBone} from './skeleton-transform.mjs';

export function boneChannelFactor(b,channel,scale,mirror){
  const sign=mirror?-1:1;
  if(channel==='x')return scale*(b.parent?1:sign);
  if(channel==='y')return scale*(b.parent?sign:1);
  if(channel==='angle'||channel==='shear')return sign;
  return 1;
}

export function boneMotion(src,dest,channel,mirror){
  if(channel==='scale')return v=>v;
  const a=src[channel]??affineDefaults[channel],b=dest[channel]??affineDefaults[channel];
  if(channel==='scaleX'||channel==='scaleY')return v=>b*v/a;
  const factor=boneChannelFactor(src,channel,dest.length/src.length,mirror);
  return v=>b+(v-a)*factor;
}

export function finalMotion(src,dest,channel,mirror,from,to){
  if(channel==='local'){
    const fields=boneChannels.map(c=>boneMotion(src,dest,c,mirror));
    return values=>fields.map((map,i)=>map(values[i]));
  }
  const scale=dest.length/src.length;
  const axes=[scale,0,0,mirror?-scale:scale,0,0],back=invert(axes);
  const frame=mul(mul(to,axes),invert(from));
  return world=>mul(mul(frame,world),back);
}

function drivers(b,axis,scale,mirror){
  return Object.fromEntries(Object.entries(b.drivers).map(([channel,list])=>{
    const factor=boneChannelFactor(b,channel,scale,mirror);
    return [channel,list.map(d=>{
      const param=axis(d.parameter);
      if(!param)throw Error('参数 '+d.parameter+' 未匹配');
      return {...d,parameter:param.name,rest:param.convert(d.rest??param.neutral),gain:d.gain*factor/param.factor};
    })];
  }));
}

export const skeletonScale=(src,dest)=>Math.min(dest[2]/src[2],dest[3]/src[3]);

export function transferSkeleton(rig,template,view,options,axis,report){
  const {mirror=false,prefix='copy-',bones={}}=options;
  const [x,y,w,h]=template.view,[u,v,width,height]=view;
  const scale=options.scale??skeletonScale(template.view,view),[du,dv]=options.offset??[0,0];
  if(!(scale>0)||![du,dv,scale].every(Number.isFinite))throw Error('骨架需要正缩放比例和有效的平移');
  const sign=mirror?-1:1,sx=sign*scale,move=[sx,0,0,scale,u+width/2-(x+w/2)*sx+du,v+height/2-(y+h/2)*scale+dv];
  const src=restBoneFrames(template.bones),selection=new Set(template.selectedBones),links=new Map();
  let dest=restBoneFrames(rig.bones);
  for(const b of src.ordered){
    const selected=selection.has(b.id);
    const id=bones[b.id]??(selected?prefix:'')+b.id;
    if(dest.byId.has(id)){
      if(selected&&bones[b.id]===undefined){report.skipped.push('骨 '+id+' 已存在，请指定映射或换前缀');continue;}
      links.set(b.id,dest.byId.get(id));report.notes.push('骨 '+b.id+' → '+id+'　沿用已有骨');continue;
    }
    if(!selected)continue;
    const parent=b.parent?links.get(b.parent)?.id:null;
    if(parent===undefined){report.skipped.push(b.id+'　缺少父骨 '+b.parent);continue;}
    try{
      // Reflect the local Y axis as well so bone tips keep pointing along positive X.
      const world=mul(mul(move,src.world.get(b.id)),[1/scale,0,0,sign/scale,0,0]);
      const item=relativeBone({...b,id,length:b.length*scale},parent,dest.world.get(parent)??unit,world,
        src.signs.get(b.id),dest.signs.get(parent)??1);
      if(b.drivers)item.drivers=drivers(b,axis,scale,mirror);
      const check=restBoneFrames([...rig.bones,item]);
      rig.bones.push(item);links.set(b.id,item);dest=check;
      report.commands.push({op:'skeleton.set',value:item});
      report.notes.push('骨 '+b.id+' → '+item.id+'　新建');
    }catch(e){report.skipped.push(b.id+'　'+e.message);}
  }
  return links;
}
