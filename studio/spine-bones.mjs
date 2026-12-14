import {invert,mul,rotate,unit} from './geometry.mjs';
import {restBoneFrames} from './skeleton.mjs';
import {bearing,shortest} from './skeleton-transform.mjs';

const flipY=[1,0,0,-1,0,0];
const epsilon=1e-8;
function localPose(matrix,parent,previous=0){
  const [a,b,c,d,x,y]=mul(invert(parent),matrix);
  const scaleX=Math.hypot(a,b),scaleY=Math.hypot(c,d)*Math.sign(a*d-b*c);
  if(!(scaleX>epsilon&&Math.abs(scaleY)>epsilon))throw Error('部件变换退化，无法建立 Spine 骨骼，请使用逐帧版');
  const rotation=previous+shortest(bearing([a,b])-previous);
  const shearY=shortest(bearing([c/scaleY,d/scaleY])-rotation-90);
  return {x,y,rotation,scaleX,scaleY,shearY};
}

function keyBone(record,time,world){
  const setup=record.setup;
  const current=localPose(world.get(record.index),world.get(record.parent.index),record.rotation);
  record.rotation=current.rotation;
  const {x,y,rotation,scaleX,scaleY,shearY}=current,tracks=record.tracks;
  tracks.translate.push({time,x:x-setup.x,y:y-setup.y});
  tracks.rotate.push({time,value:rotation-setup.rotation});
  tracks.scale.push({time,x:scaleX/setup.scaleX,y:scaleY/setup.scaleY});
  tracks.shear.push({time,x:0,y:shearY-setup.shearY});
}

export function createBones(rig,svgToSpine){
  const {ordered,world:rest}=restBoneFrames(rig.bones??[]);
  const names=new Set(ordered.map(b=>b.id)),native=new Map();
  function unique(name){
    while(names.has(name))name='_'+name;
    names.add(name);return name;
  }
  const root={name:unique('root'),index:0,matrix:unit};
  const bones=[{name:root.name}],records=[];
  function add(name,parent,matrix,length){
    const setup=localPose(matrix,parent.matrix);
    const record={name,parent,matrix,setup,index:bones.length,rotation:setup.rotation,
      tracks:{translate:[],rotate:[],scale:[],shear:[]}};
    bones.push({name,parent:parent.name,length,...setup});records.push(record);
    return record;
  }
  const convert=m=>mul(svgToSpine,mul(m,flipY));
  for(const b of ordered){
    native.set(b.id,add(b.id,native.get(b.parent)??root,convert(rest.get(b.id)),b.length));
  }
  const head=rig.bone,origin=head&&[1,0,0,1,...head.pivot];
  const legacy=head&&add(unique(head.id),root,convert(origin),0);
  function part(label,parent,matrix){
    return add(unique(label),parent??root,matrix,0);
  }
  function sample({modeling,pose}){
    const world=new Map([[0,unit]]);
    for(const [id,b] of native)world.set(b.index,convert(modeling.bones[id]));
    if(legacy)world.set(legacy.index,convert(mul(rotate(head.pivot,pose[head.roll]),origin)));
    return world;
  }
  function timelines(){
    const out=Object.create(null);
    for(const {name,tracks} of records){
      const used=Object.entries(tracks).filter(([kind,keys])=>keys.some(k=>kind==='rotate'?
        Math.abs(k.value)>epsilon:Math.abs(k.x-(kind==='scale'?1:0))>epsilon||Math.abs(k.y-(kind==='scale'?1:0))>epsilon));
      if(used.length)out[name]=Object.fromEntries(used);
    }
    return out;
  }
  return {bones,native,legacy,part,sample,timelines,key(time,world){for(const b of records)keyBone(b,time,world);}};
}
