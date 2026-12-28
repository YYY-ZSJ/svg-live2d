import {at,invert} from './geometry.mjs';
import {regionPoints,replayRig} from './spine-replay.mjs';
import {rigProof} from './spine-proof.mjs';

const tolerance=1e-4;
function displacement(first,current){
  return current.reduce((max,p,i)=>Math.max(max,Math.abs(p[0]-first[i][0]),Math.abs(p[1]-first[i][1])),0);
}
function wrong(part,reason,time){
  throw Error('骨架未保留 '+(part.id??part.region.name)+' 在 '+time.toFixed(4)+' 秒的'+reason+'，请检查绑定或改用逐帧保真版');
}

function measure(row,surface,world){
  const {part}=row,{mesh,bone,placement,alpha,colors}=part;
  const matrix=world.get(bone.index);
  const points=mesh?mesh.order.map(i=>surface[i]):regionPoints(placement,matrix);
  const {value,time}=alpha.at(-1),{light,dark}=colors.at(-1);
  row.first??=points;
  const travel=displacement(row.first,points),fade=Math.abs(value-alpha[0].value);
  const changed=colors[0].light!==light||colors[0].dark!==dark;
  row.travel=Math.max(row.travel,travel);
  row.alpha=Math.max(row.alpha,fade);
  row.tint||=changed;
  if(surface&&!mesh){
    const back=invert(matrix),local=surface.map(p=>at(back,p));
    row.rest??=local;
    if(displacement(row.rest,local)>tolerance)wrong(part,'局部变形',time);
  }
  return {part,points,light,dark,alpha:value,travel,fade,changed};
}

function verifySlots(layers,shot,time){
  let pointError=0,alphaError=0,points=0;
  for(const [i,layer] of layers.entries()){
    const source=shot.byName.get(layer.name),{part}=source;
    if(shot.order[i]!==layer.name)wrong(part,'绘序',time);
    const error=displacement(source.points,layer.points);
    if(!(error<=tolerance)||layer.points.length!==source.points.length)wrong(part,'世界坐标',time);
    const alpha=Math.abs(source.alpha-layer.alpha);
    if(!(alpha<=tolerance)||source.light!==layer.light||source.dark!==layer.dark)wrong(part,'槽位颜色',time);
    points+=layer.points.length;
    pointError=Math.max(pointError,error);alphaError=Math.max(alphaError,alpha);
  }
  return {time,slots:layers.length,points,pointError,alphaError};
}

export function rigMotionCheck(parts,spec){
  const rows=parts.map(part=>({part,travel:0,alpha:0,tint:false}));
  const names=parts.map(p=>p.region.name),samples=spec.frames.length;
  const fixed=new Set([0,1,2,3,4].map(k=>Math.round((samples-1)*k/4)));
  const shots=new Map(),peaks=new Map();
  function sample(index,posed,world,order=names){
    const list=rows.map(row=>measure(row,posed.get(row.part),world));
    const scores={travel:0,fade:0,tint:0,order:0};
    for(const [i,r] of list.entries()){
      scores.travel=Math.max(scores.travel,r.travel);
      scores.fade=Math.max(scores.fade,r.fade);
      scores.tint+=Number(r.changed);
      scores.order+=Number(order[i]!==names[i]);
    }
    const shot={index,order,byName:new Map(list.map(s=>[s.part.region.name,s]))};
    if(fixed.has(index))shots.set(index,shot);
    for(const [key,value] of Object.entries(scores)){
      if(value>(peaks.get(key)?.value??0))peaks.set(key,{value,shot});
    }
  }
  async function finish(frame,data,options,zip){
    for(const {shot} of peaks.values())shots.set(shot.index,shot);
    const changes=rows.map(({part,travel,alpha,tint})=>({slot:part.region.name,target:part.id,travel,alpha,tint,
      ...part.approximation&&{linearColorError:part.approximation}}));
    const orderChanges=data.animations.animation.drawOrder?.length??0;
    const still=!orderChanges&&changes.every(c=>c.travel<=tolerance&&c.alpha<=tolerance&&!c.tint);
    const proof=rigProof(spec,parts,shots.size);
    let first;
    for(const [index,{time}] of spec.frames.entries()){
      if(options.signal?.aborted)throw Error('导出已取消');
      const shot=shots.get(index);
      if(!shot&&!still)continue;
      const canvas=await frame.pixels(spec.start+time);
      if(still){
        const pixels=canvas.getContext('2d').getImageData(0,0,canvas.width,canvas.height).data;
        first??=pixels;
        if(pixels.some((v,i)=>v!==first[i]))
          throw Error('骨架未保留原画运动 @ '+time.toFixed(4)+' 秒，请检查网格、材质或遮罩，或改用逐帧保真版：'+
            parts.map(p=>p.id??p.region.name).join('、'));
      }
      if(shot){
        const layers=replayRig(data,index,time);
        proof.compare(canvas,layers,verifySlots(layers,shot,time));
      }
    }
    const image=await proof.image();
    await zip.add(proof.result.comparison,image);
    return {image,motionCheck:{samples,orderChanges,changes,proof:proof.result}};
  }
  return {sample,finish};
}
