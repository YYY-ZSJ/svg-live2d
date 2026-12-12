import {unit,mul,invert,at,rotate,strandMatrix} from './geometry.mjs';
import {element,wrap,transform,importDrawing} from './svg-dom.mjs';
import {surfaceCameras,projectSurface} from './projection-stack.mjs';
import {viewKeys} from './view-shape.mjs';
import {mountGaze} from './gaze.mjs';
import {bindEye} from './eyelids.mjs';
import {checkedPose,indexTree} from './model.mjs';
import {sourceSpaces,resolveRest} from './binding-anchors.mjs';
import {mountModeling} from './modeling-runtime.mjs';
import {mountDynamics} from './dynamics.mjs';
import {resolveDrivers} from './parameter-drivers.mjs';
import {collectDrawIslands} from './draw-islands.mjs';
import {authoredInstances} from './skin-appearance.mjs';
import {sourceAppearanceRoot} from './vector-runtime-css.mjs';

import {bindOcclusion} from './local-occlusion.mjs';
import {mountMaterials} from './material-runtime.mjs';
import {mountCrossings} from './crossing-order.mjs';

export function mountDrawing(host,model,{pixelRatio}={}) {
  const rig=model.rig, legacy=Boolean(rig.bone||rig.surfaces.length||rig.strands.length||rig.eyes.length||rig.occlusion.length||rig.crossings?.length);
  const keyedMaterials=rig.materials?.length||model.animation.materials?.length||model.animation.clips?.some(c=>c.materials?.length);
  const svg=importDrawing(host,model.source.svg,model.view,model.resources,legacy||Boolean(keyedMaterials));
  const get=id=>{const n=svg.id===id?svg:svg.getElementById(id);if(!n) throw Error('绑定缺少 SVG 对象 '+id);return n;};
  const indexed=indexTree(model.source.svg);
  let restSpaces;
  const rest=(kind,s)=>s.anchors?resolveRest(kind,s,indexed,restSpaces??=sourceSpaces(model.source.svg)):s;
  const localSpace=el=>{
    const m=svg.getScreenCTM().inverse().multiply(el.getScreenCTM());
    return [m.a,m.b,m.c,m.d,m.e,m.f];
  };
  const toParent=(matrix,basis)=>mul(invert(basis),mul(matrix,basis));
  const defs=element('defs');
  if(rig.eyes.length||rig.occlusion.length||rig.crossings?.length)svg.prepend(defs);
  let seq=0;const fresh=()=>{let id;do{id='studio-runtime-'+(++seq);}while(svg.getElementById(id));return id;};
  const uses=authoredInstances(svg),redirected=new Set();
  const wrapBound=node=>{
    const outer=wrap(node),instances=uses.get(node.id);
    if(instances && !redirected.has(node.id)) {
      outer.id=fresh();instances.forEach(redirect=>redirect(outer.id));redirected.add(node.id);
    }
    return outer;
  };
  const boneMembers=(rig.bone?.members??[]).map(id=>{const el=wrapBound(get(id));return {el,basis:localSpace(el)};});
  const islands=collectDrawIslands(svg,rig,get,uses);
  const surfaces=rig.surfaces.map(s=>({...s,cameras:surfaceCameras(rig,s),correct:viewKeys(rig,s.id),elements:islands.has(s.id)?[islands.get(s.id)]:s.targets.map(id=>wrapBound(get(id)))}));
  for(const s of surfaces) s.bases=s.elements.map(localSpace);
  const hair=rig.strands.map(def=>{
    const s=rest('strand',def),node=get(s.target),el=wrapBound(node);
    return {...s,el,basis:mul(invert(localSpace(el)),localSpace(node))};
  });
  const eyes=rig.eyes.map(s=>({parameter:s.parameter,draw:bindEye(rest('eye',s),get,defs,fresh(),wrapBound)}));
  const gaze=mountGaze(rig,get,defs,fresh);
  const projections=new Map();
  function matteSource(id) {
    if(projections.has(id))return projections.get(id);
    const holder=element('g');
    if(!sourceAppearanceRoot(svg,holder))return id;
    const source=get(id);source.before(holder);holder.append(source);holder.id=fresh();
    projections.set(id,holder.id);return holder.id;
  }
  const mask=bindOcclusion(rig.occlusion,surfaces,get,defs,fresh,svg,matteSource);
  const modeling=mountModeling(svg,model,pixelRatio),dynamics=mountDynamics(svg,model,hair,modeling.bindPhysics);
  const materials=mountMaterials(svg,model);
  const crossings=mountCrossings(svg,model,get,defs,fresh,indexed,pixelRatio);
  function draw(pose,context={}) {
    const {occlusion=true}=context;
    materials.restore();
    const p=resolveDrivers(rig,{...model.pose,...checkedPose(rig,pose)});
    const bone=rig.bone?rotate(rig.bone.pivot,p[rig.bone.roll]):unit;
    for(const {el,basis} of boneMembers) transform(el,toParent(bone,basis));
    const planes=new Map(surfaces.map(s=>{const plane=projectSurface(s.cameras,s,p);return [s.id,s.correct?mul(plane,s.correct(p)):plane];})), landmarks={};
    for(const s of surfaces) {
      const matrix=planes.get(s.id);
      const local=s.parent?mul(invert(planes.get(s.parent)),matrix):matrix;
      s.elements.forEach((el,i)=>transform(el,toParent(local,s.bases[i])));
      landmarks[s.id]=at(mul(bone,matrix),s.center);
    }
    let rootError=0,tipTravel=0;
    for(const strand of hair) {
      const local=strandMatrix(strand,p[rig.projection.yaw],p[rig.projection.pitch]);transform(strand.el,mul(strand.basis,mul(local,invert(strand.basis))));
      const diff=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
      rootError=Math.max(rootError,diff(at(local,strand.root),strand.root));
      tipTravel=Math.max(tipTravel,diff(at(local,strand.tip),strand.tip));
    }
    for(const eye of eyes) eye.draw(p[eye.parameter]);
    const gazePositions=gaze(p);
    const physics=dynamics(p,context),modeled=modeling(p,context);
    for(const curve of Object.values(modeled.curves))tipTravel=Math.max(tipTravel,curve.tipTravel);
    return {pose:p,landmarks,gaze:gazePositions,rootError,tipTravel,modeling:modeled,physics,materials:materials.draw(p,context),occlusion:mask(p,occlusion),crossings:crossings(p,occlusion===true),crossingIssues:crossings.issues,crossingCoverage:{...crossings.coverage}};
  }
  draw(model.pose);
  return {svg,get frame(){return crossings.frame();},draw};
}
