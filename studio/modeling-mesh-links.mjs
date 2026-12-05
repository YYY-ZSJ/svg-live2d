import {at,invert,mul,unit} from './geometry.mjs';
import {cageMotion} from './skin-surface.mjs';

const contains=(a,b)=>a===b||a.slice(2).some(n=>Array.isArray(n)&&contains(n,b));
export function meshLinkSource(rig,link){
  const kind=link.sourceKind??'skin';
  if(kind==='curve')return rig.curves?.find(c=>c.id===link.source);
  if(kind==='skin')return rig.skins?.find(s=>s.id===link.source&&s.mesh);
  throw Error('共享形变来源应为 skin 或 curve');
}
export function checkMeshLinks(rig,index,requireDrawing){
  const skins=rig.skins??[],links=rig.meshLinks??[],targets=new Set();
  for(const link of links){
    if(link.render!=null&&!['path','sample'].includes(link.render))throw Error('链接材质绘制方式应为 path 或 sample');
    requireDrawing(link.target);const master=meshLinkSource(rig,link);
    if(!master)throw Error('链接材质需要已有主网格蒙皮或发束曲线 '+link.id);
    requireDrawing(master.target);const source=index.get(master.target),target=index.get(link.target);
    if(targets.has(link.target)||contains(source,target)||contains(target,source))throw Error('链接材质与主网格需要独立绘制对象 '+link.target);
    targets.add(link.target);
    const own=[...skins,...(rig.curves??[]),...(rig.forms??[]),...(rig.physics??[])];
    if(own.some(r=>r.target===link.target))throw Error('链接材质直接使用主网格的形变，请先移除独立绑定 '+link.target);
    for(const other of [...skins.filter(s=>s.mesh),...(rig.curves??[]),...links.filter(x=>x!==link)]){
      const node=index.get(other.target);
      if(node&&(contains(node,target)||contains(target,node)))throw Error('链接材质不可与其他非线性表面嵌套 '+link.target);
    }
    const m=link.materialToSource;
    if(m!=null){
      if(!Array.isArray(m)||m.length!==6||!m.every(Number.isFinite))throw Error('材质到主表面的映射需要六个 SVG 矩阵数值');
      invert(m);
    }
  }
}

// The optional rest mapping is target material → master material. Triangle IDs and weights stay on the master.
export function meshLinkFrame(link,record,master){
  const map=link.materialToSource??mul(master.rootInverse,record.root),back=invert(map);
  const {vertices,triangles}=master.skin.mesh,reflected=map[0]*map[3]-map[1]*map[2]<0;
  const mesh={vertices:vertices.map(p=>at(back,p)),triangles:reflected?triangles.map(([a,b,c])=>[a,c,b]):triangles};
  const rootToRoot=link.materialToSource?mul(record.root,mul(back,master.rootInverse)):unit;
  return {master,mesh,rootToRoot,render:link.render};
}

export function linkedSurface(record,masterPoints,toLocal,ancestor){
  const m=mul(toLocal,record.link.rootToRoot),posedVertices=masterPoints.map(p=>at(m,p));
  const motion=cageMotion(record.skin.mesh,posedVertices);
  return {absolute:ancestor,affine:motion.affine,motion,opacity:1,visible:true,posedVertices};
}
