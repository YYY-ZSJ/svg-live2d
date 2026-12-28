import {checkBindOffsets,weightedPoint} from './skin-influences.mjs';

export function checkWeightedPoints(points,weights,bones,bindOffsets){
  if(!Array.isArray(points)||points.length<2||!points.every(p=>Array.isArray(p)&&p.length===2&&p.every(Number.isFinite)))
    throw Error('路径或边界需要有限坐标点');
  if(bindOffsets!==undefined)checkBindOffsets({bindOffsets,vertexWeights:weights,mesh:{vertices:points}},bones);
  if(weights===undefined)return;
  if(!Array.isArray(weights)||weights.length!==points.length)throw Error('逐点权重数量不匹配');
  for(const row of weights){
    if(!Object.values(row).some(v=>v>0)||Object.entries(row).some(([id,w])=>!bones.has(id)||!Number.isFinite(w)||w<0))
      throw Error('顶点引用未知骨或权重无效');
  }
}
export function posePoints(points,offsets,weights,matrix,bindOffsets){
  return points.map(([x,y],i)=>{
    const p=[x+(offsets?.[i][0]??0),y+(offsets?.[i][1]??0)];
    return weights?weightedPoint(p,weights[i],bindOffsets?.[i],offsets?.[i]?.[2],matrix):p;
  });
}
