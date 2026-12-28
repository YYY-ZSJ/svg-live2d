import {projectedRelative} from './skin-projection.mjs';
import {at,invert,mul,unit} from './geometry.mjs';
import {weightedMatrix} from './skeleton.mjs';
import {weightedPoint} from './skin-influences.mjs';
import {cageBasis,cageMotion} from './skin-surface.mjs';
import {makeCurveRig,matchEdge} from './skin-curve.mjs';
import {meshLinkFrame,meshLinkSource} from './modeling-mesh-links.mjs';
import {jointArc} from './skin-joint-arc.mjs';
import {bindFoldGuard} from './skin-fold-guard.mjs';
import {bindSharedEdges} from './skin-shared-edge.mjs';
import {bindForms} from './blend-forms.mjs';
import {bindSpringTransform} from './dynamics-transform.mjs';
import {selectorAppearance,authoredInstances,drawVisibility} from './skin-appearance.mjs';
import {makeCurveSheets} from './skin-curve-sheet.mjs';
import {refinePositions} from './skin-refinement.mjs';
import {makeDeformers} from './modeling-deformers.mjs';
import {mountInkPartitions} from './ink-partition-dom.mjs';

const six=m=>[m.a,m.b,m.c,m.d,m.e,m.f];
function sourceSpace(svg) {
  const rootInverse=invert(six(svg.getScreenCTM()));
  return el=>mul(rootInverse,six(el.getScreenCTM()));
}

function binding(rig,id,root,axes){
  return {id,root,rootInverse:invert(root),forms:bindForms(rig,id,axes),skin:rig.skins?.find(s=>s.target===id)};
}

function surfaceRecord(id,get,spaces,rig,svg,instances,flat,axisCache) {
  const node=get(id),root=spaces(node),parent=spaces(node.parentNode),local=mul(invert(parent),root);
  const record=binding(rig,id,root,axisCache);
  return {...record,node,local,
    flat,...flat?{}:{direct:bindSpringTransform(node),visibility:drawVisibility(node),instances:instances.get(id)??[],
    appearance:record.skin?.mesh?selectorAppearance(svg,node):null}};
}

export function curveMesh(record,mesh) {
  const m=record.rootInverse,mirrored=m[0]*m[3]<m[1]*m[2];
  return {vertices:mesh.vertices.map(p=>at(m,p)),triangles:mirrored?mesh.triangles.map(([a,b,c])=>[a,c,b]):mesh.triangles};
}

function restPoints(rest,buffer){
  if(!buffer)return rest?.map(p=>[p[0],p[1]]);
  for(let i=0;i<rest.length;i++){
    const dst=buffer[i],src=rest[i];
    dst[0]=src[0];dst[1]=src[1];
  }
  return buffer;
}

export function localForms(record,pose,curveVertices,control,offsets,{buffer,spring}={}) {
  let matrix=unit,opacity=1,visible=true;
  const vertices=curveVertices?.map(p=>at(record.rootInverse,p))??restPoints(record.rest,buffer);
  if(offsets)vertices.forEach((v,i)=>{v[0]+=offsets[i][0];v[1]+=offsets[i][1];});
  for (const sample of record.forms) {
    const f=sample(pose,record.flat?vertices:undefined),m=f.matrix;
    opacity*=f.opacity;visible&&=f.visibility>=0.5;
    if(m===unit&&!f.offsets.length)continue;
    matrix=matrix===unit?m:mul(m,matrix);
    if(!vertices)continue;
    if(!f.offsets.length&&m[0]===1&&m[1]===0&&m[2]===0&&m[3]===1&&m[4]===0&&m[5]===0)continue;
    for(let i=0;i<vertices.length;i++){
      const p=vertices[i],d=f.offsets[i],x=p[0]+(d?.[0]??0),y=p[1]+(d?.[1]??0);
      p[0]=m[0]*x+m[2]*y+m[4];p[1]=m[1]*x+m[3]*y+m[5];
    }
  }
  if(control){
    if(control.affine)matrix=mul(mul(record.rootInverse,mul(control.affine,record.root)),matrix);
    vertices?.forEach((p,i)=>{vertices[i]=at(record.rootInverse,control.project(at(record.root,p)));});
  }
  if (spring) {
    matrix=mul(spring,matrix);
    vertices?.forEach((p,i)=>{vertices[i]=at(spring,p);});
  }
  return {matrix,opacity,visible,vertices};
}

export function sampleSurface(r,pose,skeleton,ancestor,frame) {
  const {curveVertices,weldTo,controls,fitEdges,offsets}=frame;
  const {matrix,opacity,visible,vertices}=localForms(r,pose,curveVertices,controls.get(r.control),offsets,frame),skin=r.skin;
  if(!vertices&&!skin?.weights&&!r.outerRecord)
    return {absolute:ancestor,affine:matrix,motion:null,opacity,visible};
  const rigid=skin?.weights?weightedMatrix(skin.weights,skeleton.delta):null;
  const absolute=rigid??ancestor;
  const parent=r.ancestor&&!skeleton.projected?invert(ancestor):unit;
  const toLocal=delta=>r.ancestor&&skeleton.projected
    ?mul(r.rootInverse,mul(projectedRelative(ancestor,delta),r.root))
    :mul(r.rootInverse,mul(parent,mul(delta,r.root)));
  // The source SVG ancestor already contributes its own control outside this subtree.
  const outer=controls.get(r.outerRecord?.control),compensate=outer?mul(r.rootInverse,mul(invert(outer.affine),r.root)):unit;
  const rigidLocal=rigid?toLocal(rigid):null;
  let affine=rigid?mul(rigidLocal,matrix):matrix,motion=null,posedVertices;
  if(outer)affine=mul(compensate,affine);
  if (vertices) {
    const bend=r.bend?.(skeleton,toLocal);
    let output=vertices;
    if(skin.vertexWeights||outer||rigid)output=vertices.map((p,i)=>{
      const weights=skin.vertexWeights?.[i];
      const rest=skin.bindOffsets?.[i],extra=offsets?.[i]?.[2];
      let linear;
      if(rest||extra)linear=weightedPoint(p,weights??skin.weights,rest,extra,id=>toLocal(skeleton.delta.get(id)));
      else{
        const m=weights?toLocal(weightedMatrix(weights,skeleton.delta)):rigidLocal;
        linear=m?at(m,p):p;
      }
      const point=bend?bend(p,i,linear):linear;
      return outer?at(compensate,point):point;
    });
    refinePositions(skin.mesh,output);
    if(weldTo){
      const weld=matchEdge(output.slice(0,2),weldTo);
      output=output.map(p=>at(weld,p));
    }
    if(fitEdges)output=fitEdges(output);
    posedVertices=output;motion=cageMotion(r.cage??skin.mesh,output,r.basis,!r.flat);affine=motion.affine;
  }
  return {absolute,affine,motion,opacity,visible,posedVertices};
}

function bindSurfaces(records,rig,curves,deformers,flat,svg){
  const byId=new Map(records.map(r=>[r.id,r]));
  for(const ink of rig.inkBindings??[]){
    const moving=byId.get(ink.piece??ink.target),owner=byId.get(ink.owner);
    if(ink.binding==='shared-weights')moving.skin={weights:owner.skin.weights};
  }
  for(const [id,sheet] of makeCurveSheets(curves.items)){
    const r=byId.get(id);r.curveSheet=sheet;
    r.skin={...r.skin,mesh:curveMesh(r,sheet.mesh)};
    if(!flat)r.appearance??=selectorAppearance(svg,r.node);
  }
  for (const c of curves.items.values()){
    if(c.source.sheet||c.source.materialField)continue;
    const r=byId.get(c.source.target);
    r.curve=c;
    r.skin={...r.skin,mesh:curveMesh(r,c.mesh)};
    if(!flat)r.appearance??=selectorAppearance(svg,r.node);
    if(c.source.parent)r.curveParent=byId.get(curves.items.get(c.source.parent.id).source.target);
  }
  for(const link of rig.meshLinks??[]){
    const r=byId.get(link.target),master=byId.get(meshLinkSource(rig,link).target);
    r.link=meshLinkFrame(link,r,master);r.skin={mesh:r.link.mesh};if(!flat)r.appearance=selectorAppearance(svg,r.node);master.hasLinks=true;
  }
  bindSharedEdges(rig,byId);
  for (const r of records) {
    if(r.skin?.foldGuard?.joint)r.bend=jointArc(r,rig.bones);
    if(r.skin?.foldGuard)r.guard=bindFoldGuard(r.skin,rig.sharedEdges);
    if(r.skin?.mesh){
      const mesh=r.skin.mesh;
      r.rest=mesh.vertices.map(p=>[p[0],p[1]]);
      if(flat)r.cage={vertices:r.rest,triangles:mesh.triangles.map(t=>[t[0],t[1],t[2]])};
      r.basis=cageBasis(r.cage??mesh);
    }
    r.control=deformers.targets.get(r.id);
  }
}

// The main thread has already measured the SVG and sorted dependencies.
export function restoreSurfacePlan(rig,{rows,lids}){
  const axes=new Map(),curves=makeCurveRig(rig),deformers=makeDeformers(rig);
  const records=rows.map(({id,root,pureOpacity,isolateAlpha})=>({
    ...binding(rig,id,root,axes),flat:true,pureOpacity,isolateAlpha
  }));
  bindSurfaces(records,rig,curves,deformers,true);
  for(const [i,r] of records.entries()){
    const row=rows[i];
    r.parent=records[row.parent];r.ancestor=records[row.ancestor];r.outerRecord=records[row.outer];
  }
  return {records,curves,deformers,lids,inkPieces:new Map()};
}

export function surfaceTargets(rig,extraTargets=[],deformers=makeDeformers(rig)){
  const slots=rig.slots??[],ids=new Set([...(rig.forms??[]).map(f=>f.target),...(rig.skins??[]).map(s=>s.target),
    ...(rig.curves??[]).map(c=>c.target),...(rig.meshLinks??[]).map(l=>l.target),...(rig.inkBindings??[]).map(r=>r.piece??r.target),
    ...deformers.targets.keys(),...slots.flatMap(s=>Object.values(s.choices)),...extraTargets]);
  return ids;
}

export function orderSurfaces(records){
  const sorted=[],done=new Set(),pending=new Set();
  function first(r){
    if(!r||done.has(r))return;
    if(pending.has(r))throw Error('表面依赖、接缝或绘制祖先形成循环');
    const members=r.glue?.members??[r];
    for(const item of members)pending.add(item);
    for(const item of members){
      first(item.parent);first(item.ancestor);first(item.outerRecord);first(item.curveParent);first(item.link?.master);
      for(const e of item.sharedEdges??[])first(e.source);
    }
    for(const item of members){pending.delete(item);done.add(item);sorted.push(item);}
  }
  records.forEach(first);records.splice(0,records.length,...sorted);
}

export function surfacePlan(svg,rig,flat=false,extraTargets=[]){
  const curves=makeCurveRig(rig),deformers=makeDeformers(rig),get=id=>{
    const node=svg.id===id?svg:svg.getElementById(id);if (!node) throw Error('找不到绑定绘图对象 '+id);return node;
  };
  const ids=surfaceTargets(rig,extraTargets,deformers);
  const records=[],inkPieces=flat?new Map():mountInkPartitions(svg,rig);
  if (ids.size) {
    const spaces=sourceSpace(svg),instances=authoredInstances(svg),axisCache=new Map();
    for (const id of ids) records.push(surfaceRecord(id,get,spaces,rig,svg,instances,flat,axisCache));
    bindSurfaces(records,rig,curves,deformers,flat,svg);
    const depth=r=>{let n=r.node,d=0;while(n!==svg){d++;n=n.parentNode;}return d;};
    records.sort((a,b)=>depth(a)-depth(b));
    for(const r of records){
      r.parent=records.filter(p=>p!==r&&p.node.contains(r.node)).at(-1);
      r.ancestor=records.filter(p=>p!==r&&p.skin?.weights&&p.node.contains(r.node)).at(-1);
      if(r.control)r.outerRecord=records.filter(p=>p!==r&&p.control&&p.node.contains(r.node)).at(-1);
    }
    orderSurfaces(records);
  }
  return {records,curves,deformers,get,inkPieces};
}
