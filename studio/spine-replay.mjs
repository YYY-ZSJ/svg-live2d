import {at,mul,rad,unit} from './geometry.mjs';
import {orderedSlots} from './interop-spine-order.mjs';

// This reader only accepts the dense setup-relative tracks written by Spine Rig ZIP.
// Rebuild the result from attachment data, not the in-memory Studio transforms.
function worldBones(bones,tracks,index){
  const byName=new Map();
  return bones.map(b=>{
    const t=tracks[b.name];
    const r=(b.rotation??0)+(t?.rotate?.[index].value??0);
    const rx=rad(r+(t?.shear?.[index].x??0)),ry=rad(r+90+(b.shearY??0)+(t?.shear?.[index].y??0));
    const sx=(b.scaleX??1)*(t?.scale?.[index].x??1),sy=(b.scaleY??1)*(t?.scale?.[index].y??1);
    const x=(b.x??0)+(t?.translate?.[index].x??0),y=(b.y??0)+(t?.translate?.[index].y??0);
    const local=[sx*Math.cos(rx),sx*Math.sin(rx),sy*Math.cos(ry),sy*Math.sin(ry),x,y];
    const world=mul(b.parent?byName.get(b.parent):unit,local);
    byName.set(b.name,world);
    return world;
  });
}

export function regionPoints({x,y,width,height},matrix){
  const w=width/2,h=height/2;
  return [[x-w,y+h],[x+w,y+h],[x+w,y-h],[x-w,y-h]].map(p=>at(matrix,p));
}

function meshPoints({vertices,uvs},bone,world,offsets=[]){
  const points=[],weighted=vertices.length!==uvs.length;
  let cursor=0,d=0;
  for(let i=0;i<uvs.length;i+=2){
    const count=weighted?vertices[cursor++]:1;
    let x=0,y=0;
    for(let j=0;j<count;j++){
      const matrix=weighted?world[vertices[cursor++]]:bone;
      const v=[vertices[cursor++]+(offsets[d++]??0),vertices[cursor++]+(offsets[d++]??0)];
      const [px,py]=at(matrix,v),weight=weighted?vertices[cursor++]:1;
      x+=px*weight;y+=py*weight;
    }
    points.push([x,y]);
  }
  if(cursor!==vertices.length||offsets.length&&offsets.length!==d)throw Error('导出网格绑定或变形长度不符');
  return points;
}

export function replayRig(data,index,time){
  const tracks=data.animations.animation,attachments=data.skins[0].attachments;
  const matrices=worldBones(data.bones,tracks.bones,index);
  const byName=new Map(data.bones.map((b,i)=>[b.name,matrices[i]]));
  const layers=new Map();
  for(const slot of data.slots){
    const {name,attachment}=slot,keys=tracks.slots[name],bone=byName.get(slot.bone);
    const shape=attachments[name][attachment],mesh=shape.type==='mesh';
    const offsets=tracks.attachments?.default[name]?.[attachment].deform[index].vertices;
    const points=mesh?meshPoints(shape,bone,matrices,offsets):regionPoints(shape,bone);
    const light=keys?.rgb2?.[index].light??keys?.rgb?.[index].color??slot.color?.slice(0,6)??'ffffff';
    const dark=keys?.rgb2?.[index].dark??slot.dark??'000000';
    const alpha=keys?.alpha?.[index].value??1;
    layers.set(name,{name,points,light,dark,alpha,
      uvs:mesh?shape.uvs:[0,0,1,0,1,1,0,1],triangles:mesh?shape.triangles:[0,1,2,0,2,3]});
  }
  const order=tracks.drawOrder?.findLast(k=>k.time<=time);
  return orderedSlots([...layers.keys()],order?.offsets).map(name=>layers.get(name));
}
