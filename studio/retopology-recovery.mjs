import {materialOverlap} from './material-overlap.mjs';
import {sameMaterialPoint} from './material-transfer.mjs';
import {transferInfluences} from './skin-influences.mjs';
import {normalizedWeights,vertexWeights} from './skin-weights.mjs';

const positionTolerance=1e-8,shareTolerance=1e-12;

function channel(key){
  if(!key)return '绑定';
  if(key.form)return '关键形 '+key.form+' ['+key.at+']';
  return (key.clip??'主轴')+' / '+key.track+' '+key.time+' 秒';
}

// Check authored data even if no layer ever plays it on the current timeline.
// A retained corner can still change the interpolation across a flipped diagonal.
export function removalCheck(old,skin,map,reverse,lost){
  const id=old.id,mesh=old.mesh;
  const indices=new Set(map.rows.map(r=>r.from[0]));
  if(reverse.outside||map.rows.some(r=>r.from.length!==1)||indices.size!==map.rows.length||
     indices.size+lost.length!==mesh.vertices.length)
    throw Error(id+' 有未覆盖或重合的材料点，无法验证减点');
  const {oldArea,newArea,shared,compare}=materialOverlap(mesh,skin.mesh);
  if(Math.max(Math.abs(oldArea-shared),Math.abs(newArea-shared))>oldArea*positionTolerance)
    throw Error(id+' 减点前后材料覆盖范围不一致或有重叠');

  function protect(i,field){
    throw Object.assign(Error(id+' 的顶点 '+i+' 无法恢复 '+field),
      {hint:'可在此次减点中加入 mesh.keep:['+i+'] 保留该点周围的分面并重新核验'});
  }
  function check(source,current,field,tolerance=positionTolerance){
    const peak=compare(source,current);
    if(!peak)throw Error(id+' 没有共同材料面');
    if(peak.distance<=tolerance)return;
    const face=mesh.triangles[peak.oldFace];
    const point=face.find(i=>!indices.has(i)&&sameMaterialPoint(mesh.vertices[i],peak.rest));
    if(point!==undefined)protect(point,field);
    throw Object.assign(Error(id+' 的原面 '+peak.oldFace+' 无法保持 '+field+' 的插值'),
      {hint:'试用 mesh.keep:['+face[0]+'] 保留局部分面并复查'});
  }
  function scalars(source,current,field){
    const vectors=values=>values.map(x=>[x,0]);
    check(vectors(source),vectors(current),field,shareTolerance);
  }

  const weights=s=>s.mesh.vertices.map((_,i)=>normalizedWeights(vertexWeights(s,i)));
  const before=weights(old),after=weights(skin);
  const bones=new Set(before.flatMap(Object.keys));
  if(skin.vertexWeights)for(const bone of bones){
    const shares=rows=>rows.map(row=>row[bone]??0);
    scalars(shares(before),shares(after),'骨权重 '+bone);
  }
  function influences(source,current,key){
    const recovered=transferInfluences(skin,current,reverse);
    for(const [j,i] of lost.entries()){
      const a=source[i]??{},b=recovered[j];
      for(const bone of new Set([...Object.keys(a),...Object.keys(b)]))
        if(!sameMaterialPoint(a[bone]??[0,0],b[bone]??[0,0]))protect(i,channel(key)+' 分骨偏移 '+bone);
    }
    for(const bone of bones){
      const weighted=(values,rows)=>values.map((v,i)=>{
        const [x,y]=v?.[bone]??[0,0],w=rows[i][bone]??0;
        return [x*w,y*w];
      });
      check(weighted(source,before),weighted(current,after),channel(key)+' 分骨偏移 '+bone);
    }
  }
  if(old.bindOffsets)influences(old.bindOffsets,skin.bindOffsets);
  return {scalars,influences,vectors:(src,dst,key)=>check(src,dst,channel(key)+' 位移')};
}
