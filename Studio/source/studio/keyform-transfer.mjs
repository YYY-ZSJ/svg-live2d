import {at,invert,mix,mul,unit} from './geometry.mjs';
import {buildKeyform,withoutAxisInfluence} from './keyforms.mjs';
import {layoutGeometry} from './vector-layout-geometry.mjs';
import {transferMap} from './material-transfer.mjs';
import {cageBounds} from './skin-extend.mjs';

const linear=(m,[x,y])=>[m[0]*x+m[2]*y,m[1]*x+m[3]*y];
const pairMix=(a,b,w)=>a.map((v,i)=>mix(v,b[i],w));
const sameKey=(a,b)=>Array.isArray(b)&&a.length===b.length&&a.every((n,i)=>n===b[i]);
const sampleAt=(form,key)=>buildKeyform(withoutAxisInfluence(form))(Object.fromEntries(form.axes.map((a,i)=>[a.parameter,key[i]])));

function transferSpace(model,index,source,dest,mirror){
  if(!mirror){
    const a=source.pivot??[0,0],b=dest.pivot??[0,0];
    return [1,0,0,1,b[0]-a[0],b[1]-a[1]];
  }
  if(!['x','y'].includes(mirror.axis)||!Number.isFinite(mirror.origin))throw Error('镜像需要指定静止原图轴 x 或 y 及坐标');
  const layout=layoutGeometry(model,index,{ids:[source.target,dest.target],measure:false});
  const space=id=>{const e=layout.entries.get(id);if(!e?.matrix||e.error)throw Error('无法确定镜像对象的静止坐标 '+id);return e.matrix;};
  const axis=mirror.axis==='x'?[-1,0,0,1,2*mirror.origin,0]:[1,0,0,-1,0,2*mirror.origin];
  return mul(invert(space(dest.target)),mul(axis,space(source.target)));
}

function fitMaterial(src,dst){
  if(!src||!dst)throw Error('按材料面插值需要源和目标网格');
  const [x,y,w,h]=cageBounds(src.vertices),[u,v,width,height]=cageBounds(dst.vertices);
  const a=width/w,d=height/h;
  return [a,0,0,d,u-a*x,v-d*y];
}

function correspondence(src,dst,space,map,mirror){
  if(!src||src.length!==dst.length)throw Error('两侧网格顶点数不同，需先建立对应网格');
  if(map!==undefined){
    if(!Array.isArray(map)||map.length!==dst.length||new Set(map).size!==map.length||map.some(i=>!Number.isInteger(i)||i<0||i>=src.length))throw Error('顶点对应表必须是从目标到源的一一对应索引');
    return map;
  }
  if(!mirror)return dst.map((_,i)=>i);
  const transformed=src.map(p=>at(space,p)),radius=1e-7*Math.max(1,...dst.map(p=>Math.hypot(...p)));
  const result=dst.map(p=>{
    const indices=transformed.flatMap((q,i)=>Math.hypot(q[0]-p[0],q[1]-p[1])<=radius?[i]:[]);
    if(indices.length!==1)throw Error('镜像网格顶点没有唯一对应，请指定 vertexMap');
    return indices[0];
  });
  if(new Set(result).size!==result.length)throw Error('镜像网格重复匹配，请指定 vertexMap');
  return result;
}

function channels(m,pivot,reference){
  const [a,b,c,d]=m;
  if(Math.abs(a*c+b*d)>1e-9*Math.max(1,Math.hypot(a,b)*Math.hypot(c,d)))return null;
  const sx=Math.hypot(a,b),sy=sx?(a*d-b*c)/sx:Math.hypot(c,d);
  const raw=(sx?Math.atan2(b,a):Math.atan2(-c,d))*180/Math.PI;
  const angle=raw+360*Math.round((reference-raw)/360),moved=at(m,pivot);
  return {move:moved.map((n,i)=>n-pivot[i]),angle,scale:[sx,sy]};
}

function authoredPoints(mesh,form){
  return mesh.map((p,i)=>at(form.matrix,p.map((n,j)=>n+(form.offsets[i]?.[j]??0))));
}

export function transferKey(model,index,cmd){
  const lookup=id=>{const f=model.rig.forms?.find(f=>f.id===id);if(!f)throw Error('找不到关键形 '+id);return f;};
  const source=lookup(cmd.source),dest=lookup(cmd.id),w=cmd.weight??1;
  if(!source.keys.some(k=>sameKey(k.at,cmd.from)))throw Error('来源不是已制作的关键形格点');
  if(!Array.isArray(cmd.at)||cmd.at.length!==dest.axes.length||dest.axes.some((a,i)=>!a.keys.includes(cmd.at[i])))throw Error('目标格点不在目标参数轴上');
  if(!Number.isFinite(w)||w<0||w>1)throw Error('混合权重应在 0 至 1 之间');
  const mesh=id=>model.rig.skins?.find(v=>v.target===id)?.mesh;
  const src=mesh(source.target),dst=mesh(dest.target);
  if(cmd.material&&cmd.vertexMap!==undefined)throw Error('材料面插值和手工顶点对应只能选一种');
  const space=cmd.material&&!cmd.mirror?fitMaterial(src,dst):transferSpace(model,index,source,dest,cmd.mirror);
  const s=sampleAt(source,cmd.from),base=sampleAt(dest,cmd.at);
  const matrix=mul(space,mul(s.matrix,invert(space)));
  const ref=(space[0]*space[3]-space[1]*space[2]<0?-1:1)*s.angle;
  const affine=channels(matrix,dest.pivot??[0,0],ref);
  const targetMesh=dst?.vertices,local=cmd.vertices!==undefined;
  if(local&&(!Array.isArray(cmd.vertices)||!cmd.vertices.length||new Set(cmd.vertices).size!==cmd.vertices.length||cmd.vertices.some(i=>!Number.isInteger(i)||!targetMesh||i<0||i>=targetMesh.length)))throw Error('局部修形请指定目标网格上的不同顶点');
  let offsets=[];
  if(s.offsets.length||cmd.vertexMap!==undefined){
    if(!targetMesh)throw Error('带顶点修形的源需要目标网格');
    if(cmd.material){
      const back=invert(space),map=transferMap(src,targetMesh.map(p=>at(back,p)),cmd.maxDistance);
      offsets=map.vectors(s.offsets).map(p=>linear(space,p));
    }else{
      const map=correspondence(src?.vertices,targetMesh,space,cmd.vertexMap,cmd.mirror);
      offsets=map.map(i=>linear(space,s.offsets[i]??[0,0]));
    }
  }
  const value={opacity:local?base.opacity:mix(base.opacity,s.opacity,w),visible:(local||w<.5?base.visibility:s.visibility)>=.5};
  if(targetMesh&&(local||!affine||w!==1)){
    const selected=local?new Set(cmd.vertices):null,old=authoredPoints(targetMesh,base),next=authoredPoints(targetMesh,{matrix,offsets});
    value.offsets=targetMesh.map((p,i)=>pairMix(old[i],next[i],selected&&!selected.has(i)?0:w).map((n,j)=>n-p[j]));
  }else{
    if(!affine)throw Error('该局部轴组合产生剪切；为目标建立网格后可精确传递');
    value.move=pairMix(base.move,affine.move,w);value.scale=pairMix(base.scale,affine.scale,w);value.angle=mix(base.angle,affine.angle,w);
    if(offsets.length)value.offsets=offsets;
  }
  return {op:'form.key',id:dest.id,at:[...cmd.at],value};
}
