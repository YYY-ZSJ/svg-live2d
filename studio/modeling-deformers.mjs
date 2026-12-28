import {at,invert,mul,unit} from './geometry.mjs';
import {buildKeyform} from './keyforms.mjs';

const cellCount=n=>Number.isInteger(n)&&n>=1&&n<=32;

function frames(items) {
  const source=new Map(items.map(v=>[v.id,v])),rest=new Map(),pending=new Set();
  function frame(id){
    if(!id)return unit;
    if(rest.has(id))return rest.get(id);
    if(pending.has(id))throw Error('变形器父级存在循环 '+id);
    const d=source.get(id);if(!d)throw Error('变形器父级不存在 '+id);
    const m=d.frame??unit;
    if(!Array.isArray(m)||m.length!==6||!m.every(Number.isFinite))throw Error('变形器局部坐标系无效 '+id);
    pending.add(id);const absolute=mul(frame(d.parent),m);invert(absolute);
    pending.delete(id);rest.set(id,absolute);return absolute;
  }
  items.forEach(d=>frame(d.id));return {source,rest,frame};
}

export function reparentDeformer(items,id,parent,keepWorld=true){
  const {source,frame}=frames(items),original=source.get(id);
  if(!original)throw Error('变形器不存在 '+id);
  if(parent&&!source.has(parent))throw Error('变形器父级不存在 '+parent);
  for(let d=source.get(parent);d;d=source.get(d.parent))if(d.id===id)throw Error('变形器父级存在循环 '+id);
  return {...original,parent:parent??null,...(keepWorld?{frame:mul(invert(frame(parent)),frame(id))}:{})};
}

function gridSize(grid){
  if(!grid||!cellCount(grid.cols)||!cellCount(grid.rows)||!Array.isArray(grid.bounds)||grid.bounds.length!==4||
      !grid.bounds.every(Number.isFinite)||grid.bounds[2]<=0||grid.bounds[3]<=0)throw Error('弯曲变形格需要正尺寸和每轴 1 到 32 个单元');
  return (grid.cols+1)*(grid.rows+1);
}

export function checkDeformers(rig,index,requireDrawing,checkForm) {
  const items=rig.deformers??[];if(!items.length)return;
  const {source}=frames(items),owner=new Map();
  const meshes=new Set([...(rig.skins??[]).filter(s=>s.mesh).map(s=>s.target),...(rig.curves??[]).map(c=>c.target)]);
  const linked=new Set((rig.meshLinks??[]).map(l=>l.target)),hasWarp=id=>{
    for(let d=source.get(id);d;d=source.get(d.parent))if(d.kind==='warp')return true;
    return false;
  };
  for(const d of items){
    if(!['rotation','warp'].includes(d.kind)||!Array.isArray(d.targets))throw Error('变形器需要类别与 SVG 对象列表 '+d.id);
    const count=d.kind==='warp'?gridSize(d.grid):0;
    checkForm(d,rig,count);
    for(const {value:v} of d.keys){
      if(v.opacity!=null||v.visible!=null)throw Error('逻辑变形器仅接受几何通道，可见性使用对象形状 '+d.id);
      if(v.scale?.some(s=>s<=0))throw Error('变形器动画缩放必须保持正值，可在静止坐标系镜像 '+d.id);
    }
    for(const target of d.targets){
      requireDrawing(target);
      if(owner.has(target))throw Error('SVG 对象只能指定一个直接变形器 '+target);
      if(linked.has(target))throw Error('请将变形器绑定到链接网格的主表面 '+target);
      if(hasWarp(d.id)&&!meshes.has(target))throw Error('弯曲变形需要覆盖目标的材料网格或曲线面 '+target);
      owner.set(target,d.id);
    }
  }
  // Tiled parents have no single invertible frame for separately controlled children.
  const independent=new Set([...owner.keys(),...(rig.skins??[]).map(s=>s.target),...(rig.curves??[]).map(c=>c.target),...linked]);
  function children(node,outer){
    for(const c of node.slice(2).filter(Array.isArray)){
      if(independent.has(c[1].id))throw Error('非线性父表面内有独立控制对象，请把控制器分配到绘制叶子 '+outer+' / '+c[1].id);
      children(c,outer);
    }
  }
  const tiled=new Set([...(rig.skins??[]).filter(s=>s.vertexWeights).map(s=>s.target),...(rig.curves??[]).map(c=>c.target),
    ...(rig.forms??[]).filter(f=>f.keys.some(k=>k.value.offsets)).map(f=>f.target)]);
  for(const [target,id] of owner)if(hasWarp(id)||tiled.has(target))children(index.get(target),target);
  for(const target of tiled){
    if(owner.has(target))continue;
    const contains=n=>n.slice(2).some(child=>Array.isArray(child)&&(owner.has(child[1].id)||contains(child)));
    if(contains(index.get(target)))throw Error('变形器目标位于独立非线性父表面内，请在绘制叶子绑定 '+target);
  }
}

// Clamp displacement at the lattice boundary; the underlying point retains its own coordinate.
export function warpPoint([x,y],{bounds:[left,top,width,height],cols,rows},offsets){
  const u=Math.max(0,Math.min(cols,(x-left)*cols/width)),v=Math.max(0,Math.min(rows,(y-top)*rows/height));
  const i=Math.min(cols-1,Math.floor(u)),j=Math.min(rows-1,Math.floor(v)),s=u-i,t=v-j,a=j*(cols+1)+i;
  let dx=0,dy=0;
  for(const [k,w] of [[a,(1-s)*(1-t)],[a+1,s*(1-t)],[a+cols+1,(1-s)*t],[a+cols+2,s*t]]){
    dx+=offsets[k][0]*w;dy+=offsets[k][1]*w;
  }
  return [x+dx,y+dy];
}

export function makeDeformers(rig){
  const items=rig.deformers??[],{source,rest}=frames(items);
  const keyforms=new Map(items.map(d=>[d.id,buildKeyform(d)])),targets=new Map(items.flatMap(d=>d.targets.map(id=>[id,d.id])));
  function solve(pose,stopAt){
    const poses=new Map();
    for(const [id,frame] of rest){
      const d=source.get(id),v=keyforms.get(id)(pose),undo=invert(frame),parent=poses.get(d.parent);
      if(id===stopAt){
        poses.set(id,{affine:undo,project:p=>at(undo,p)});continue;
      }
      const deform=d.kind==='warp'&&v.offsets.some(p=>p[0]||p[1]);
      const posed=mul(frame,v.matrix),local=mul(posed,undo);
      const affine=!deform&&(!parent||parent.affine)?mul(parent?.affine??unit,local):null;
      const project=affine?p=>at(affine,p):p=>{
        const point=deform?at(posed,warpPoint(at(undo,p),d.grid,v.offsets)):at(local,p);
        return parent?parent.project(point):point;
      };
      poses.set(id,{affine,project});
    }
    return poses;
  }
  return {targets,solve,rest};
}
