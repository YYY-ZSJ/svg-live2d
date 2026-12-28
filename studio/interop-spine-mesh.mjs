import {residuals} from './skin-influences.mjs';
import {at,invert,mul,unit} from './geometry.mjs';
import {restBoneFrames} from './skeleton.mjs';
import {sourceSpaces} from './binding-anchors.mjs';
import {checkCage} from './modeling-check.mjs';
import {signedArea} from './keyforms.mjs';
import {vertexWeights} from './skin-weights.mjs';
import {topologyId} from './deform-track.mjs';
import {spineTopology} from './spine-mesh.mjs';
import {spineRefinements,bonePoints} from './interop-spine-refinement.mjs';

export function meshSpaces(model,bones){
  let world,spaces;
  return target=>{
    world??=restBoneFrames(bones).world;
    spaces??=sourceSpaces(model.source.svg);
    const local=target===null?unit:spaces.get(target)?.local;
    if(!local)throw Error('缺少网格对象坐标系 '+target);
    const inv=invert(local),byBone=new Map();
    return id=>{
      if(!world.has(id))throw Error('未映射影响骨 '+id);
      if(!byBone.has(id)){
        const from=mul(inv,world.get(id));
        byBone.set(id,{from,to:invert(from)});
      }
      return byBone.get(id);
    };
  };
}
export const direction=(m,x,y)=>[m[0]*x+m[2]*y,m[1]*x+m[3]*y];
export function weightedCenter(ids,points,weights){
  const center=[0,0];let sum=0;
  for(const [j,id] of ids.entries()){
    const w=weights[id];
    center[0]+=points[j][0]*w;center[1]+=points[j][1]*w;sum+=w;
  }
  if(!(sum>0))throw Error('顶点没有有效影响');
  return center.map(x=>x/sum);
}

export function readRows(vertices,count,bone,names,space){
  if(!Number.isInteger(count)||count<3||!Array.isArray(vertices)||count*2>vertices.length||!vertices.every(Number.isFinite))
    throw Error('顶点数量或数值无效');
  const weighted=vertices.length!==count*2,rows=[];
  let k=0;
  for(let i=0;i<count;i++){
    const n=weighted?vertices[k++]:1,ids=[],points=[],weights=Object.create(null);
    if(!Number.isInteger(n)||n<1||n>names.length)throw Error('影响骨数量不符');
    for(let j=0;j<n;j++){
      const id=weighted?names[vertices[k++]]:bone,x=vertices[k++],y=vertices[k++],w=weighted?vertices[k++]:1;
      if(!id||Object.hasOwn(weights,id)||!Number.isFinite(w)||w<0||y==null)throw Error('骨索引、局部点或权重无效');
      ids.push(id);weights[id]=w;points.push(at(space(id).from,[x,-y]));
    }
    rows.push({ids,points,weights});
  }
  if(k!==vertices.length)throw Error('顶点流尾部有额外数值');
  return {rows,weighted};
}

function meshFaces(triangles,vertices){
  if(!Array.isArray(triangles)||triangles.length%3)throw Error('三角形列表无效');
  const faces=[];
  for(let i=0;i<triangles.length;i+=3){
    const [a,b,c]=triangles.slice(i,i+3);
    if(![a,b,c].every(v=>Number.isInteger(v)&&vertices[v]))throw Error('网格顶点索引越界');
    faces.push(signedArea([vertices[a],vertices[b],vertices[c]])>=0?[a,b,c]:[a,c,b]);
  }
  return faces;
}

export function readMesh(record,skin,context,source,losses){
  const {bone,target}=record,space=context.space(target),bounds=context.bounds?.[target];
  if(bounds&&(!Array.isArray(bounds)||bounds.length!==4||!bounds.every(Number.isFinite)||bounds[2]<=0||bounds[3]<=0))
    throw Error('材质范围应为 [x,y,宽,高]');
  const {uvs,triangles}=source;
  if(!Array.isArray(uvs)||!uvs.every(Number.isFinite))throw Error('网格 UV 无效');
  const {rows,weighted}=readRows(source.vertices,uvs.length/2,bone,context.names,space);
  const vertices=rows.map(({ids,points,weights},i)=>bounds?
    [bounds[0]+uvs[i*2]*bounds[2],bounds[1]+uvs[i*2+1]*bounds[3]]:weightedCenter(ids,points,weights));
  skin.mesh={vertices,triangles:meshFaces(triangles,vertices)};
  checkCage(skin.mesh);
  if(weighted){
    delete skin.weights;skin.vertexWeights=rows.map(r=>r.weights);
    record.influenceOrder=rows.map(r=>r.ids);
    if(rows.some(r=>Math.abs(Object.values(r.weights).reduce((s,w)=>s+w,0)-1)>1e-5))
      losses.push(target+' 权重和偏离 1，Studio 已按各顶点归一化');
  }
  const bind=rows.map(({ids,points},i)=>residuals(ids,points,vertices[i]));
  if(bind.some(r=>Object.keys(r).length))skin.bindOffsets=bind;
  const fields=['type','name','path','width','height','color','hull','edges','uvs','triangles'];
  record.region=Object.fromEntries(fields.filter(k=>Object.hasOwn(source,k)).map(k=>[k,source[k]]));
  record.topology=topologyId(skin);
  if(bounds)record.bounds=bounds;
  if(source.sequence)losses.push(target+' 网格序列未映射');
  if(source.color&&source.color!=='ffffffff')losses.push(target+' 网格颜色只保留在交换信息');
  return {skin,space,rows:rows.map(r=>r.ids)};
}

function materialRegion(region,skin,prior,bounds){
  const n=skin.mesh.vertices.length;
  if(!prior?.topology||prior.topology!==topologyId(skin)){
    if(!Array.isArray(bounds)||bounds.length!==4||!bounds.every(Number.isFinite)||bounds[2]<=0||bounds[3]<=0)
      throw Error('新网格或拓扑变更后需要 meshBounds 重新定位 UV');
    const [x,y,w,h]=bounds,points=skin.mesh.vertices;
    const {order,triangles,hull}=spineTopology(skin.mesh,points.map(([a,b])=>[a,-b]));
    const uvs=order.flatMap(i=>[(points[i][0]-x)/w,(points[i][1]-y)/h]);
    if(uvs.some(v=>v< -1e-6||v>1.000001))throw Error('网格在指定材质边界外');
    const data={...region,type:'mesh',uvs,triangles,hull};delete data.edges;
    return {order,data};
  }
  if(!Array.isArray(region.uvs)||region.uvs.length!==n*2||!region.uvs.every(Number.isFinite))
    throw Error('缺少逐点 UV');
  return {data:{...region,type:'mesh'},order:Array.from({length:n},(_,i)=>i)};
}

export function writeMesh(skin,bone,prior,region,context){
  const space=context.space(skin.target);
  const bounds=context.bounds?.[skin.target]??prior?.bounds;
  const {data,order}=materialRegion(region,skin,prior,bounds);
  const layout=prior?.topology===topologyId(skin)?prior.influenceOrder:null;
  return writeRows(skin,bone,layout,context,{data,order,space});
}

export function writeRows(skin,bone,layout,context,{data,order,space}){
  // A uniform binding still needs per-bone points unless it follows the slot bone alone.
  const uniform=Object.keys(skin.weights??{}),vertices=[],rows=[];
  const weighted=!!skin.vertexWeights||uniform.length!==1||uniform[0]!==bone;
  const refinements=spineRefinements(skin),point=bonePoints(refinements,skin.mesh.vertices,skin.bindOffsets);
  for(const i of order){
    const weights=refinements?.rows[i]??vertexWeights(skin,i),preferred=layout?.[i]??[];
    const ids=preferred.filter(id=>Object.hasOwn(weights??{},id));
    for(const id of Object.keys(weights??{}))if(!ids.includes(id))ids.push(id);
    if(!ids.length)throw Error('顶点没有有效影响');
    if(weighted)vertices.push(ids.length);
    const total=Object.values(weights).reduce((a,b)=>a+b,0);
    for(const id of ids){
      const [x,y]=at(space(id).to,point(i,id));
      if(weighted)vertices.push(context.indices.get(id),x,-y,weights[id]/total);
      else vertices.push(x,-y);
    }
    rows.push(ids);
  }
  data.vertices=vertices;
  return {data,skin,rows,space,order,refinements};
}
