import {orderChoice} from './drawing-order.mjs';
import {projectionOf,protectProjected} from './skin-projection.mjs';
import {boneReport} from './bone-projection.mjs';
import {at,invert,mul,unit} from './geometry.mjs';
import {element} from './svg-dom.mjs';
import {animatedSkeleton} from './animated-skeleton.mjs';
import {makeSkinSurface,nearUnit,paintSurfaces} from './skin-surface.mjs';
import {curveEdge} from './skin-curve.mjs';
import {sourceGuides} from './skeleton-path-source.mjs';
import {bindPathGuides} from './skeleton-path-dom.mjs';
import {bindSlots} from './modeling-outfits.mjs';
import {makeLinkedPathSurface} from './mesh-path-surface.mjs';
import {linkedSurface} from './modeling-mesh-links.mjs';
import {bindAttachments} from './modeling-attachments.mjs';
import {propertySampler} from './property-sampler.mjs';
import {foldedFaces} from './skin-topology.mjs';
import {placeSharedEdges} from './skin-shared-edge.mjs';
import {protectSurface} from './skin-fold-guard.mjs';
import {solveGlue} from './skin-glue.mjs';

import {surfacePlan,sampleSurface} from './surface-plan.mjs';

const six=m=>[m.a,m.b,m.c,m.d,m.e,m.f];
const baseScreen=r=>mul(six((r.tiles?.holder.parentElement??r.node.parentElement).getScreenCTM()),r.local);
function bindOrders(rules,get) {
  return rules.map(rule=>{
    const parent=get(rule.parent),targets=rule.targets.map(get);
    const direct=el=>{while(el.parentNode!==parent){el=el.parentNode;if(!el)throw Error('绘制对象已离开父级 '+rule.id);}return el;};
    const original=[...parent.children],rest=[...targets].sort((a,b)=>original.indexOf(direct(a))-original.indexOf(direct(b)));
    const originalIds=rest.map(n=>n.id);
    let current=rest;
    return (pose,override)=>{
      const {requested:ids,state}=orderChoice(rule,pose,override,originalIds);
      const requested=ids===originalIds?rest:ids===rule.targets?targets:ids.map(get);
      if (!current.every((node,i)=>node===requested[i])) {
        const desired=requested.map(direct);
        if (new Set(desired).size!==desired.length) throw Error('派生绘制组包含多个绘序对象 '+rule.id);
        const positions=[...parent.children].filter(n=>desired.includes(n)).map(n=>{
          const anchor=document.createComment('order');n.before(anchor);return anchor;
        });
        positions.forEach((anchor,i)=>anchor.replaceWith(desired[i]));current=requested;
      }
      return state;
    };
  });
}

function showSurface(r,{affine,motion,opacity,visible,posedVertices},slot,ensureMesh,paints) {
  if (affine) {
    r.tiles?.clear();r.direct(nearUnit(affine)?null:affine);
  } else {
    r.direct(null);
    r.tiles??=ensureMesh(r);
    const job=r.tiles.apply(motion.matrices,posedVertices,motion.folds);
    if(Array.isArray(job))paints.push(...job);else if(job)paints.push(job);
  }
  r.visibility(opacity,visible,slot);
}

function protectMesh(r,result,plane){
  return plane?protectProjected(r,result,plane):r.guard?protectSurface(r,result):null;
}

export function mountModeling(svg,model,pixelRatio,output) {
  const rig=model.rig,{curves,deformers,records,get,inkPieces}=output?.plan??surfacePlan(svg,rig);
  const guides=svg?bindPathGuides(svg,records,rig.constraints??[]):sourceGuides(model);
  const solve=animatedSkeleton(model,guides);
  const orderRows=rig.orders??[],orders=output?.orders??bindOrders(orderRows,get),slotPose=bindSlots(rig),attachments=bindAttachments(rig,output?null:get,model.source.svg);
  const propertiesAt=propertySampler(model);
  let defs,nextId=0;
  const pixelPaths=new Map(),springs=new Map();
  function ensureMesh(r,part) {
    if (!defs) {defs=element('defs');svg.prepend(defs);}
    const fresh=()=>{let id;do{id='model-cage-'+(++nextId);}while(svg.getElementById(id));return id;};
    const master=r.link?.master??r;
    const {node,local,appearance,instances,bounds}=part??r;
    return makeSkinSurface(node,r.skin.mesh,local,defs,fresh,appearance,instances,pixelRatio,master.hasLinks?pixelPaths:null,bounds);
  }
  // Inspect authored paths before other skins install their synthetic <use> elements.
  if(!output)for(const r of records){
    if(r.skin?.mesh&&(r.link?.render??r.skin.render)==='path')
      r.tiles=makeLinkedPathSurface(svg,r.node,model,r.skin.mesh,part=>ensureMesh(r,part),r.direct);
  }
  function draw(pose,context={}) {
    const {inspectGeometry=false,animation=false,time,live}=context;
    pixelPaths.clear();
    const properties=propertiesAt(animation?time:undefined,live);
    if(context.editOffsets)properties.deforms=context.editOffsets;
    const skeleton=solve(pose,properties,context),curvePose=curves.solve(pose),screens=new Map(),absolute=new Map(),folded={},foldDetails={},meshes={},seams={};
    const controlPose=deformers.solve(pose);
    const sharedEdges={},paints=output?null:[];
    const {visible,slots,slotDetails,outfitStack,slotTints}=slotPose(pose,properties.slots,context.sequenceTime??(animation?time:undefined),properties.tints);
    const screen=output?unit:(inspectGeometry||rig.meshLinks?.length)?six(svg.getScreenCTM()):null,toSvg=screen?invert(screen):null,masterPoints=new Map();
    const coupled=rig.sharedEdges?.some(s=>s.mode==='both')?new Map():null;
    function linkSource({master,deformId}){
      const shared=masterPoints.get(master);
      if(!deformId||properties.deforms[deformId]===properties.deforms[master.skin.id])return shared;
      const other=sampleSurface(master,pose,skeleton,absolute.get(master.ancestor)??unit,{
        offsets:properties.deforms[deformId],controls:controlPose,spring:springs.get(master)
      });
      protectMesh(master,other,shared.plane);
      return {points:other.posedVertices.map(p=>at(shared.localToSvg,p))};
    }
    for (const r of records) {
      const ancestor=absolute.get(r.ancestor)??unit;
      const base=output?output.base(r):(r.curve||r.hasLinks||r.link||r.glue||r.donatesEdge||r.sharedEdges)?baseScreen(r):null;
      const edge=r.curveParent?curveEdge(screens.get(r.curveParent),r.curve.station,r.curve.source.parent.span):null;
      const weld=edge?.map(p=>at(invert(base),p));
      const fitEdges=r.sharedEdges?pts=>placeSharedEdges(pts,r.sharedEdges,screens,base,sharedEdges,pose):null;
      const result=r.link?linkedSurface(r,linkSource(r.link),mul(invert(base),screen),ancestor):
        sampleSurface(r,pose,skeleton,ancestor,{offsets:properties.deforms[r.skin?.id],buffer:output?.buffer(r),spring:springs.get(r),
          curveVertices:r.curveSheet?.posed(curvePose)??curvePose.get(r.curve?.id)?.vertices,weldTo:weld,controls:controlPose,fitEdges});
      absolute.set(r,result.absolute);
      if(!r.glue){publish(r,result,base,edge);continue;}
      coupled.set(r,{result,base});
      if(r!==r.glue.members.at(-1))continue;
      solveGlue(r.glue,coupled,pose,sharedEdges);
      for(const member of r.glue.members){
        const frame=coupled.get(member);
        publish(member,frame.result,frame.base,null);
      }
    }
    if(paints)paintSurfaces(svg,paints);
    // The viewport and paint bounds can omit tiles. Read the count only after layout.
    if(inspectGeometry&&paints?.length)for(const {id,tiles} of records){
      const mesh=meshes[id];
      if(mesh&&!mesh.affine&&tiles?.faceCount!==undefined)mesh.sampledFaces=tiles.faceCount;
    }
    function publish(r,result,base,edge){
      const plane=skeleton.projected&&projectionOf(r,skeleton.projected);
      const guard=protectMesh(r,result,plane);
      inkPieces.get(r.id)?.(result);
      if(output)output.draw(r,result,visible.get(r.id),base,plane);
      else showSurface(r,result,visible.get(r.id),ensureMesh,paints);
      if(r.hasLinks){
        const localToSvg=mul(toSvg,base);
        const local=r.flat&&!skeleton.projected&&unit.every((v,i)=>v===localToSvg[i]);
        const points=local?result.posedVertices:result.posedVertices.map(p=>at(localToSvg,p));
        masterPoints.set(r,{plane,localToSvg,points,motion:local&&!r.guard?result.motion:null});
      }
      if (result.motion) {
        meshes[r.id]={triangles:r.skin.mesh.triangles.length,affine:Boolean(result.affine)};
        if(plane)meshes[r.id].projection={edgeOn:plane.edgeOn,mirrored:plane.mirrored,collapsed:result.motion.collapsed?.length??0};
        if(guard)meshes[r.id].guard=guard;
        if((r.link?.render??r.skin.render)==='path')meshes[r.id].rendering=output?{method:'atlas-sampling'}:r.tiles?.rendering??{method:'source-affine'};
        if (inspectGeometry) {
          const {vertices:source,triangles}=r.skin.mesh;
          // Hidden outfit choices may report an identity CTM. The solved points still have a valid parent frame.
          const rootSpace=mul(toSvg,base??baseScreen(r)),points=result.posedVertices;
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
    return {curves:motion,...context.sliders&&{sliders:context.sliders},activeBones:[...skeleton.activeBones],...boneReport(skeleton),
      ...skeleton.physics&&{bonePhysics:skeleton.physics},constraintError:skeleton.errors,ik:skeleton.ik,paths:skeleton.paths,
      slots,...slotTints&&{slotTints},slotDetails,outfitStack,attachments:attachments(skeleton,slots,properties.bounds,properties.orders,pose),
      orders:orders.map((f,i)=>f(pose,properties.orders[orderRows[i].id])),properties,meshes,folded,foldDetails,seams,sharedEdges};
  }
  draw.bindPhysics=id=>{
    const r=records.find(s=>s.id===id);
    return r?matrix=>springs.set(r,matrix):null;
  };
  return draw;
}
