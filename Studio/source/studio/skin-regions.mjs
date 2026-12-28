import {at,invert,mul,unit} from './geometry.mjs';
import {regularCage} from './keyforms.mjs';
import {sourceFingerprint} from './source-identity.mjs';
import {layoutGeometry,unionBounds} from './vector-layout-geometry.mjs';

// The rectangles describe rigid material and a surrounding transition in rest SVG
// coordinates. They never clip or duplicate any paint. The result is a regular skin.
const maxRegions=4;
const sorted=values=>[...new Set(values)].sort((a,b)=>a-b);
const overlaps=(a,b)=>a[0]<b[2]&&b[0]<a[2]&&a[1]<b[3]&&b[1]<a[3];

export function regionFrame(ends){
  if(!ends)return unit;
  if(!Array.isArray(ends)||ends.length!==2||!ends.every(p=>Array.isArray(p)&&p.length===2&&p.every(Number.isFinite)))throw Error('参考轴需要静止 SVG 中两个端点');
  const [[x,y],[r,b]]=ends,dx=r-x,dy=b-y,length=Math.hypot(dx,dy);
  if(!(length>0))throw Error('参考轴的两端不能重合');
  return [dx/length,dy/length,-dy/length,dx/length,x,y];
}

export function boxInFrame(matrix,[x,y,r,b]){
  const points=[[x,y],[r,y],[r,b],[x,b]].map(p=>at(matrix,p)),xs=points.map(p=>p[0]),ys=points.map(p=>p[1]);
  return [Math.min(...xs),Math.min(...ys),Math.max(...xs),Math.max(...ys)];
}

function supports(rows,bones,fixed){
  if(!Array.isArray(rows)||!rows.length||rows.length>maxRegions)throw Error('请选择 1 至 4 处独立运动范围');
  const result=[];
  for(const r of rows){
    if(!r||!bones.has(r.bone)||r.bone===fixed)throw Error('局部需要与外围不同的现有骨骼');
    const box=r.box;
    if(!Array.isArray(box)||box.length!==4||!box.every(Number.isFinite)||box[0]>=box[2]||box[1]>=box[3])
      throw Error('局部范围需要静止 SVG 左、上、右、下坐标');
    if(!Number.isFinite(r.margin)||r.margin<=0)throw Error('过渡宽度须为正的 SVG 长度');
    const [x,y,right,bottom]=box,margin=r.margin,outer=[x-margin,y-margin,right+margin,bottom+margin];
    if(result.some(s=>overlaps(s.outer,outer)))throw Error('两个局部的过渡带重叠，请缩小范围或过渡宽度');
    result.push({bone:r.bone,box:[...box],margin,outer});
  }
  return result;
}

function weightAt(x,y,fixed,regions){
  for(const {bone,outer,margin} of regions){
    const w=Math.min(1,(x-outer[0])/margin,(outer[2]-x)/margin,(y-outer[1])/margin,(outer[3]-y)/margin);
    if(w>1e-9)return w>=1-1e-9?{[bone]:1}:{[bone]:w,[fixed]:1-w};
  }
  return {[fixed]:1};
}

export function regionSkin(model,index,cmd,old){
  const {id,target,fixedBone,note}=cmd,bones=new Set((model.rig.bones??[]).map(b=>b.id));
  if(!bones.has(fixedBone))throw Error('请指定过渡带以外使用的现有骨骼');
  if(typeof note!=='string'||!note.trim())throw Error('请记录局部范围、叠绘或附着依据');
  if(old&&(!cmd.replace||target!==old.target))throw Error('已有蒙皮。更新同一源件的全部局部范围需要显式替换');
  if(old&&(model.rig.forms??[]).some(f=>f.target===target&&f.keys.some(k=>k.value.offsets)))throw Error('原网格含逐顶点关键形，请先迁移对应的顶点位移');
  if(old&&(model.rig.sharedEdges??[]).some(s=>s.source===id||s.target===id))throw Error('原网格有关联共享边，请先解除或迁移共享边');
  const fp=sourceFingerprint(model);
  if(cmd.expectSourceFingerprint!=null&&cmd.expectSourceFingerprint!==fp)throw Error('圈选后源画或画幅已更改，请重新对照原画');
  const regions=supports(cmd.regions,bones,fixedBone);
  const {entries,tolerance}=layoutGeometry(model,index,{ids:[target]}),entry=entries.get(target);
  if(entry?.error||!entry?.bounds||!entry?.matrix)throw Error(entry?.error??'请指定可度量的源路径或绘图组');
  const frame=regionFrame(cmd.frame),toFrame=invert(frame),bounds=boxInFrame(toFrame,entry.bounds);
  if(regions.some(r=>!overlaps(r.box,bounds)))throw Error('局部范围在源件的几何边界之外');
  const [x,y,w,h]=model.view;
  const extent=unionBounds([boxInFrame(toFrame,[x,y,x+w,y+h]),bounds,...regions.map(r=>r.outer)]);
  const pad=Math.max(tolerance*4,1e-4),axes=[0,1].map(i=>sorted([
    extent[i]-pad,extent[i+2]+pad,...regions.flatMap(r=>[r.outer[i],r.box[i],r.box[i+2],r.outer[i+2]])
  ]));
  const [xs,ys]=axes,cols=xs.length-1,rows=ys.length-1;
  const mesh=regularCage(0,0,cols,rows,cols,rows),back=mul(invert(entry.matrix),frame);
  const points=mesh.vertices.map(([i,j])=>[xs[i],ys[j]]),vertexWeights=points.map(([px,py])=>weightAt(px,py,fixedBone,regions));
  mesh.vertices=points.map(p=>at(back,p));
  if(back[0]*back[3]-back[1]*back[2]<0)mesh.triangles=mesh.triangles.map(([a,b,c])=>[a,c,b]);
  return {id,target,mesh,vertexWeights,render:cmd.render??old?.render??'path',regionBinding:{
    basis:'confirmed-rest-svg-regions',sourceFingerprint:fp,note:note.trim(),fixedBone,...(cmd.frame?{frame:structuredClone(cmd.frame)}:{}),
    regions:regions.map(({bone,box,margin})=>({bone,box,margin}))
  }};
}
