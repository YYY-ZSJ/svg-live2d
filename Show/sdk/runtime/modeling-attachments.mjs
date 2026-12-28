import {checkWeightedPoints,posePoints} from './weighted-points.mjs';
import {at,unit} from './geometry.mjs';
import {clipTargets,orderedClip} from './drawing-order.mjs';
import {bindClips,checkClip} from './attachment-clips.mjs';

const point=p=>Array.isArray(p)&&p.length===2&&p.every(Number.isFinite);
export function checkAttachments(rig,index,requireDrawing){
  const bones=new Set((rig.bones??[]).map(b=>b.id)),slots=new Map((rig.slots??[]).map(s=>[s.id,s]));
  const clipping=new Map();
  for(const a of rig.attachments??[]){
    if(a.when&&!Object.hasOwn(slots.get(a.when.slot)?.choices??{},a.when.choice))throw Error('附件条件的插槽或选项不存在 '+a.id);
    if(a.kind==='clip'){
      const type=checkClip(a,rig,index,bones);
      for(const id of clipTargets(rig,a)){
        requireDrawing(id);
        const key=id+' / '+type,prior=clipping.get(key)??[];
        if(prior.some(p=>!a.when||!p.when||a.when.slot!==p.when.slot||a.when.choice===p.when.choice))
          throw Error('同一对象的裁剪附件需要互斥的插槽选项 '+a.id);
        prior.push(a);clipping.set(key,prior);
      }
    }else{
      if(a.bone!=null&&!bones.has(a.bone))throw Error('附件引用的骨骼不存在 '+a.id);
      if(a.kind==='point'){
        if(!point(a.point)||!Number.isFinite(a.angle??0))throw Error('点附件位置或方向无效 '+a.id);
      }else if(a.kind!=='bounds'||!Array.isArray(a.points)||a.points.length<3||!a.points.every(point))
        throw Error('边界附件需要至少三个局部顶点 '+a.id);
      if(a.kind==='bounds'){
        if(a.space!==undefined&&(!a.weights||!['bone','bind'].includes(a.space)))throw Error('多骨边界可用绑定姿态或骨局部坐标');
        if(a.bone&&a.weights)throw Error('边界的单骨与多骨绑定互斥');
        checkWeightedPoints(a.points,a.weights,bones,a.bindOffsets);
      }
    }
  }
}

export function bindAttachments(rig,get,tree){
  const list=rig.attachments??[],clips=new Map(),dynamic=new Map(),geometry=[];
  for(const a of list){
    if(a.kind==='clip'){
      clips.set(a,clipTargets(rig,a));
      if(a.order)dynamic.set(a,orderedClip(rig,a,tree));
    }
    else geometry.push({a,influences:a.weights?[...new Set(a.weights.flatMap(w=>Object.keys(w).filter(id=>w[id]>0)))]:[]});
  }
  const draw=bindClips(rig,clips,get);
  return (skeleton,slots,offsets,orders,pose={})=>{
    const result=new Map(),enabled=id=>!id||!skeleton.activeBones||skeleton.activeBones.has(id);
    const active=a=>enabled(a.bone)&&(!a.when||slots[a.when.slot]===a.when.choice);
    for(const {a,influences} of geometry){
      const state={kind:a.kind,active:active(a)&&influences.every(enabled)};
      const m=skeleton.world.get(a.bone)??unit;
      if(a.kind==='point'){
        state.point=at(m,a.point);const angle=(a.angle??0)*Math.PI/180,x=Math.cos(angle),y=Math.sin(angle);
        state.angle=Math.atan2(m[1]*x+m[3]*y,m[0]*x+m[2]*y)*180/Math.PI;
      }else{
        const frames=a.space==='bind'?skeleton.delta:skeleton.world;
        const points=posePoints(a.points,offsets?.[a.id],a.weights,id=>frames.get(id),a.bindOffsets);
        state.points=a.weights?points:points.map(p=>at(m,p));
      }
      result.set(a.id,state);
    }
    for(const [a,targets] of clips){
      const boundary=result.get(a.bounds);
      const state={kind:'clip',active:active(a)&&(boundary?.active??true),inverse:!!a.inverse};
      Object.assign(state,a.startSlot?{targets:dynamic.get(a)?.(slots,pose,orders)??[...targets]}:{target:a.target},
        boundary?{bounds:a.bounds,points:boundary.points}:{resource:a.resource,space:a.space??'target'});
      result.set(a.id,state);
    }
    draw?.(result,skeleton);
    return Object.fromEntries(result);
  };
}
