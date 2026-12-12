import {at,invert,mul,unit} from './geometry.mjs';
import {element} from './svg-dom.mjs';
import {buildKeyform} from './keyforms.mjs';
import {makeSkeleton,weightedMatrix} from './skeleton.mjs';
import {cageMotion,makeSkinSurface,nearUnit} from './skin-surface.mjs';
import {selectorAppearance,authoredInstances,drawVisibility} from './skin-appearance.mjs';
import {bindSpringTransform} from './dynamics-transform.mjs';
import {makeCurveRig,curveEdge,matchEdge} from './skin-curve.mjs';
import {makeCurveSheets} from './skin-curve-sheet.mjs';
import {bindPathGuides} from './skeleton-path-dom.mjs';
import {bindSlots} from './modeling-outfits.mjs';
import {makeLinkedPathSurface} from './mesh-path-surface.mjs';
import {meshLinkFrame,meshLinkSource,linkedSurface} from './modeling-mesh-links.mjs';
import {bindAttachments} from './modeling-attachments.mjs';
import {propertySampler} from './property-tracks.mjs';
import {refinePositions} from './skin-refinement.mjs';
import {foldedFaces} from './skin-topology.mjs';
import {makeDeformers} from './modeling-deformers.mjs';
import {bindSharedEdges,placeSharedEdges} from './skin-shared-edge.mjs';
import {mountInkPartitions} from './ink-partition-dom.mjs';

const six=m=>[m.a,m.b,m.c,m.d,m.e,m.f];
const baseScreen=r=>mul(six((r.tiles?.holder.parentElement??r.node.parentElement).getScreenCTM()),r.local);
function sourceSpace(svg) {
  const rootInverse=invert(six(svg.getScreenCTM()));
  return el=>mul(rootInverse,six(el.getScreenCTM()));
}

function bindOrders(rules,get) {
  return rules.map(rule=>{
    const parent=get(rule.parent),targets=rule.targets.map(get);
    const direct=el=>{while(el.parentNode!==parent){el=el.parentNode;if(!el)throw Error('绘制对象已离开父级 '+rule.id);}return el;};
    const original=[...parent.children],rest=[...targets].sort((a,b)=>original.indexOf(direct(a))-original.indexOf(direct(b)));
    let current=rest;
    return (pose,override)=>{
      const value=pose[rule.parameter],enabled=rule.range!==undefined&&value>=rule.range[0]&&value<=rule.range[1];
      const requested=override===undefined?(enabled?targets:rest):override===null?rest:override.map(get);
      if (!current.every((node,i)=>node===requested[i])) {
        const desired=requested.map(direct);
        if (new Set(desired).size!==desired.length) throw Error('派生绘制组包含多个绘序对象 '+rule.id);
        const positions=[...parent.children].filter(n=>desired.includes(n)).map(n=>{
          const anchor=document.createComment('order');n.before(anchor);return anchor;
        });
        positions.forEach((anchor,i)=>anchor.replaceWith(desired[i]));current=requested;
      }
      return {id:rule.id,active:override===undefined?enabled:override!==null};
    };
  });
}

function surfaceRecord(id,get,spaces,rig,svg,instances) {
  const node=get(id),root=spaces(node),parent=spaces(node.parentNode),local=mul(invert(parent),root);
  const forms=(rig.forms??[]).filter(f=>f.target===id).map(buildKeyform);
  const skin=(rig.skins??[]).find(s=>s.target===id);
  return {id,node,root,rootInverse:invert(root),local,forms,skin,spring:null,
    direct:bindSpringTransform(node),visibility:drawVisibility(node),instances:instances.get(id)??[],
    appearance:skin?.mesh?selectorAppearance(svg,node):null};
}

function curveMesh(record,mesh) {
  const m=record.rootInverse,mirrored=m[0]*m[3]<m[1]*m[2];
  return {vertices:mesh.vertices.map(p=>at(m,p)),triangles:mirrored?mesh.triangles.map(([a,b,c])=>[a,c,b]):mesh.triangles};
}

function localForms(record,pose,curveVertices,control) {
  let matrix=unit,opacity=1,visible=true;
  const vertices=curveVertices?.map(p=>at(record.rootInverse,p))??record.skin?.mesh?.vertices.map(p=>[...p]);
  for (const sample of record.forms) {
    const f=sample(pose);matrix=mul(f.matrix,matrix);opacity*=f.opacity;visible&&=f.visibility>=0.5;
    vertices?.forEach((p,i)=>{
      const d=f.offsets[i]??[0,0];vertices[i]=at(f.matrix,[p[0]+d[0],p[1]+d[1]]);
    });
  }
  if(control){
    if(control.affine)matrix=mul(mul(record.rootInverse,mul(control.affine,record.root)),matrix);
    vertices?.forEach((p,i)=>{vertices[i]=at(record.rootInverse,control.project(at(record.root,p)));});
  }
  if (record.spring) {
    matrix=mul(record.spring,matrix);
    vertices?.forEach((p,i)=>{vertices[i]=at(record.spring,p);});
  }
  return {matrix,opacity,visible,vertices};
}

function sampleSurface(r,pose,skeleton,ancestor,{curveVertices,weldTo,controls,fitEdges}) {
  const {matrix,opacity,visible,vertices}=localForms(r,pose,curveVertices,controls.get(r.control)),skin=r.skin;
  const rigid=skin?.weights?weightedMatrix(skin.weights,skeleton.delta):null;
  const absolute=rigid??ancestor;
  const toLocal=delta=>mul(r.rootInverse,mul(r.ancestor?invert(ancestor):unit,mul(delta,r.root)));
  // The source SVG ancestor already contributes its own control outside this subtree.
  const outer=controls.get(r.outerRecord?.control),compensate=outer?mul(r.rootInverse,mul(invert(outer.affine),r.root)):unit;
  let affine=mul(compensate,rigid?mul(toLocal(rigid),matrix):matrix),motion=null,posedVertices;
  if (vertices) {
    let output=vertices.map((p,i)=>{
      const weights=skin.vertexWeights?.[i];
      if (weights) return at(compensate,at(toLocal(weightedMatrix(weights,skeleton.delta)),p));
      return at(compensate,rigid?at(toLocal(rigid),p):p);
    });
    refinePositions(skin.mesh,output);
    if(weldTo){
      const weld=matchEdge(output.slice(0,2),weldTo);
      output=output.map(p=>at(weld,p));
    }
    if(fitEdges)output=fitEdges(output);
    posedVertices=output;motion=cageMotion(skin.mesh,output);affine=motion.affine;
  }
  return {absolute,affine,motion,opacity,visible,posedVertices};
}

function showSurface(r,{affine,motion,opacity,visible,posedVertices},slot,ensureMesh) {
  if (affine) {
    r.tiles?.clear();r.direct(nearUnit(affine)?null:affine);
  } else {
    r.direct(null);
    r.tiles??=ensureMesh(r);r.tiles.apply(motion.matrices,posedVertices,motion.folds);
  }
  r.visibility(opacity,visible,slot);
}

export function mountModeling(svg,model,pixelRatio) {
  const rig=model.rig,curves=makeCurveRig(rig),deformers=makeDeformers(rig),get=id=>{
    const node=svg.getElementById(id);if (!node) throw Error('找不到绑定绘图对象 '+id);return node;
  };
  const slots=rig.slots??[],ids=new Set([...(rig.forms??[]).map(f=>f.target),...(rig.skins??[]).map(s=>s.target),
    ...(rig.curves??[]).map(c=>c.target),...(rig.meshLinks??[]).map(l=>l.target),...(rig.inkBindings??[]).map(r=>r.piece??r.target),
    ...deformers.targets.keys(),...slots.flatMap(s=>Object.values(s.choices))]);
  const records=[],inkPieces=mountInkPartitions(svg,rig);
  if (ids.size) {
    const spaces=sourceSpace(svg),instances=authoredInstances(svg);
    for (const id of ids) records.push(surfaceRecord(id,get,spaces,rig,svg,instances));
    const byId=new Map(records.map(r=>[r.id,r]));
    for(const ink of rig.inkBindings??[]){
      const moving=byId.get(ink.piece??ink.target),owner=byId.get(ink.owner);
      if(ink.binding==='shared-weights')moving.skin={weights:owner.skin.weights};
    }
    for(const [id,sheet] of makeCurveSheets(curves.items)){
      const r=byId.get(id);r.curveSheet=sheet;
      r.skin={...r.skin,mesh:curveMesh(r,sheet.mesh)};
      r.appearance??=selectorAppearance(svg,r.node);
    }
    for (const c of curves.items.values()){
      if(c.source.sheet||c.source.materialField)continue;
      const r=byId.get(c.source.target);
      r.curve=c;
      r.skin={...r.skin,mesh:curveMesh(r,c.mesh)};
      r.appearance??=selectorAppearance(svg,r.node);
      if(c.source.parent)r.curveParent=byId.get(curves.items.get(c.source.parent.id).source.target);
    }
    for(const link of rig.meshLinks??[]){
      const r=byId.get(link.target),master=byId.get(meshLinkSource(rig,link).target);
      r.link=meshLinkFrame(link,r,master);r.skin={mesh:r.link.mesh};r.appearance=selectorAppearance(svg,r.node);master.hasLinks=true;
    }
    bindSharedEdges(rig,byId);
    const depth=r=>{let n=r.node,d=0;while(n!==svg){d++;n=n.parentNode;}return d;};
    records.sort((a,b)=>depth(a)-depth(b));
    for (const r of records) {
      r.ancestor=records.filter(p=>p!==r&&p.skin?.weights&&p.node.contains(r.node)).at(-1);
      r.control=deformers.targets.get(r.id);
      if(r.control)r.outerRecord=records.filter(p=>p!==r&&p.control&&p.node.contains(r.node)).at(-1);
    }
    const sorted=[],done=new Set(),pending=new Set();
    function first(r){
      if(!r||done.has(r))return;if(pending.has(r))throw Error('表面依赖、接缝或绘制祖先形成循环');
      pending.add(r);
      first(r.ancestor);first(r.outerRecord);first(r.curveParent);first(r.link?.master);
      for(const e of r.sharedEdges??[])first(e.source);
      pending.delete(r);done.add(r);sorted.push(r);
    }
    records.forEach(first);records.splice(0,records.length,...sorted);
  }
  const guides=bindPathGuides(svg,records,rig.constraints??[]),solve=makeSkeleton(rig,guides.resolve);
  const orderRows=rig.orders??[],orders=bindOrders(orderRows,get),slotPose=bindSlots(rig),attachments=bindAttachments(rig,get);
  const propertiesAt=propertySampler(model);
  let defs,nextId=0;
  const pixelPaths=new Map();
  function ensureMesh(r) {
    if (!defs) {defs=element('defs');svg.prepend(defs);}
    const fresh=()=>{let id;do{id='model-cage-'+(++nextId);}while(svg.getElementById(id));return id;};
    const master=r.link?.master??r,frame=master.skin?.regionBinding?.frame;
    const commonPixels=Boolean(master.curve||master.curveSheet||frame&&master.hasLinks);
    const sample=()=>makeSkinSurface(r.node,r.skin.mesh,r.local,defs,fresh,r.appearance,r.instances,commonPixels,pixelRatio,master.hasLinks?pixelPaths:null);
    return (r.link?.render??r.skin.render)==='path'?makeLinkedPathSurface(svg,r.node,model,r.skin.mesh,sample,r.direct):sample();
  }
  function draw(pose,{inspectGeometry=false,animation=false,time}={}) {
    pixelPaths.clear();
    guides.reset();
    const properties=propertiesAt(animation?time:undefined);
    const skeleton=solve(pose,properties.bones),curvePose=curves.solve(pose),screens=new Map(),absolute=new Map(),folded={},foldDetails={},meshes={},seams={};
    const controlPose=deformers.solve(pose);
    const sharedEdges={};
    const {visible,slots,slotDetails,outfitStack}=slotPose(pose,properties.slots);
    const screen=(inspectGeometry||rig.meshLinks?.length)?six(svg.getScreenCTM()):null,toSvg=screen?invert(screen):null,masterPoints=new Map();
    for (const r of records) {
      const ancestor=absolute.get(r.ancestor)??unit;
      const base=(r.curve||r.hasLinks||r.link||r.donatesEdge||r.sharedEdges)?baseScreen(r):null;
      const edge=r.curveParent?curveEdge(screens.get(r.curveParent),r.curve.station,r.curve.source.parent.span):null;
      const weld=edge?.map(p=>at(invert(base),p));
      const fitEdges=r.sharedEdges?pts=>placeSharedEdges(pts,r.sharedEdges,screens,base,sharedEdges):null;
      const result=r.link?linkedSurface(r,masterPoints.get(r.link.master),mul(invert(base),screen),ancestor):
        sampleSurface(r,pose,skeleton,ancestor,{curveVertices:r.curveSheet?.posed(curvePose)??curvePose.get(r.curve?.id)?.vertices,weldTo:weld,controls:controlPose,fitEdges});
      absolute.set(r,result.absolute);
      inkPieces.get(r.id)?.(result);
      showSurface(r,result,visible.get(r.id),ensureMesh);
      if(r.hasLinks){
        const localToSvg=mul(toSvg,base);masterPoints.set(r,result.posedVertices.map(p=>at(localToSvg,p)));
      }
      if (result.motion) {
        meshes[r.id]={triangles:result.motion.matrices.length,affine:Boolean(result.affine)};
        if((r.link?.render??r.skin.render)==='path')meshes[r.id].rendering=r.tiles?.rendering??{method:'source-affine'};
        if (inspectGeometry) {
          const {vertices:source,triangles}=r.skin.mesh;
          const screen=result.affine?six(r.node.getScreenCTM()):mul(six(r.tiles.holder.parentElement.getScreenCTM()),r.local);
          const rootSpace=mul(toSvg,screen),points=result.affine?source:result.posedVertices;
          meshes[r.id].vertices=result.posedVertices;
          meshes[r.id].surfaceMap={source,triangles,svg:points.map(p=>at(rootSpace,p))};
          if(r.curveSheet)meshes[r.id].curveRegions=r.curveSheet.regions;
        }
        if(result.motion.folds.length){
          folded[r.id]=result.motion.folds;foldDetails[r.id]=foldedFaces(r.skin.mesh,result.posedVertices,result.motion.folds);
        }
      }
      if(r.curve||r.donatesEdge){
        const seen=result.posedVertices.map(p=>at(base,p));screens.set(r,seen);
        if(edge)seams[r.curve.id]=Math.max(...edge.map((p,i)=>Math.hypot(seen[i][0]-p[0],seen[i][1]-p[1])));
      }
    }
    const motion=Object.fromEntries(Array.from(curvePose,([id,{centers,tipTravel}])=>
      [id,{root:centers[0],tip:centers.at(-1),tipTravel}]));
    return {curves:motion,bones:Object.fromEntries(skeleton.world),constraintError:skeleton.errors,ik:skeleton.ik,paths:skeleton.paths,slots,slotDetails,outfitStack,attachments:attachments(skeleton,slots),
      orders:orders.map((f,i)=>f(pose,properties.orders[orderRows[i].id])),properties,meshes,folded,foldDetails,seams,sharedEdges};
  }
  draw.bindPhysics=id=>{
    const r=records.find(s=>s.id===id);
    return r?matrix=>{r.spring=matrix;}:null;
  };
  return draw;
}
