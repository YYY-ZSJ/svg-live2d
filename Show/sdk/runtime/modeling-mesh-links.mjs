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
    if(link.ownDeform!=null&&typeof link.ownDeform!=='boolean'||link.pinToSource!=null&&typeof link.pinToSource!=='boolean')
      throw Error('链接独立修形和主件定位需要布尔开关');
    if(link.ownDeform){
      if(link.sourceKind==='curve')throw Error('独立网格修形需要以蒙皮网格为来源');
      if(skins.some(s=>s.id===link.id))throw Error('独立网格修形 ID 已被蒙皮使用 '+link.id);
      if(rig.sharedEdges?.some(e=>e.target===master.id||e.source===master.id&&e.mode==='both'))
        throw Error('主件受共享边约束时，链接必须跟随已缝合的修形');
    }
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
  const rootToRoot=link.materialToSource&&!link.pinToSource?mul(record.root,mul(back,master.rootInverse)):unit;
  const sameRest=unit.every((v,i)=>v===map[i]);
  return {master,mesh,rootToRoot,sameRest,render:link.render,deformId:link.ownDeform?link.id:null};
}

export function linkedSurface(record,source,toLocal,ancestor){
  const m=mul(toLocal,record.link.rootToRoot);
  // The links read the current actor's points, never the shared atlas.
  const aligned=record.flat&&source.motion&&unit.every((v,i)=>v===m[i]);
  const posedVertices=aligned?source.points:source.points.map(p=>at(m,p));
  const reuse=aligned&&record.link.sameRest&&source.motion;
  const motion=reuse||cageMotion(record.cage??record.skin.mesh,posedVertices,record.basis,!record.flat);
  return {absolute:ancestor,affine:motion.affine,motion,opacity:1,visible:true,posedVertices};
}
