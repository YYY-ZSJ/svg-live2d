import {mul,invert} from './geometry.mjs';
import {element,wrap,transform,importDrawing} from './svg-dom.mjs';
import {bindProjection} from './projection-stack.mjs';
import {mountGaze} from './gaze.mjs';
import {bindEye} from './eyelids.mjs';
import {checkedPose,indexTree} from './document-read.mjs';
import {sourceSpaces,resolveRest} from './binding-anchors.mjs';
import {bindSliders} from './animation-slider.mjs';
import {mountModeling} from './modeling-runtime.mjs';
import {mountDynamics} from './dynamics.mjs';
import {poseEvaluator} from './motion-runtime.mjs';
import {collectDrawIslands} from './draw-islands.mjs';
import {authoredInstances} from './skin-appearance.mjs';
import {sourceAppearanceRoot} from './vector-runtime-css.mjs';

import {bindOcclusion} from './local-occlusion.mjs';
import {tintTargets} from './slot-tint.mjs';
import {partScopes,mountComposites} from './part-composite.mjs';
import {mountOutlines} from './outline-forms.mjs';
import {mountMaterials} from './material-runtime.mjs';
import {mountCrossings} from './crossing-order.mjs';

export function mountDrawing(host,model,{pixelRatio,onSource}={}) {
  const rig=model.rig, legacy=Boolean(rig.bone||rig.surfaces.length||rig.strands.length||rig.eyes.length||rig.occlusion.length||rig.crossings?.length);
  const keyedMaterials=rig.composites?.length||tintTargets(model).size||rig.attachments?.some(a=>a.kind==='clip')||rig.materials?.length||model.animation.materials?.length||model.animation.clips?.some(c=>c.materials?.length);
  const svg=importDrawing(host,model.source.svg,model.view,model.resources,legacy||Boolean(keyedMaterials));
  onSource?.(svg);
  const get=id=>{const n=svg.id===id?svg:svg.getElementById(id);if(!n) throw Error('绑定缺少 SVG 对象 '+id);return n;};
  const outlines=mountOutlines(rig,get);
  const scopes=partScopes(svg,rig.composites);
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
  const surfaces=rig.surfaces.map(s=>({...s,elements:islands.has(s.id)?[islands.get(s.id)]:s.targets.map(id=>wrapBound(get(id)))}));
  for(const s of surfaces) s.bases=s.elements.map(localSpace);
  const hair=rig.strands.map(def=>{
    const s=rest('strand',def),node=get(s.target),el=wrapBound(node);
    return {...s,el,basis:mul(invert(localSpace(el)),localSpace(node))};
  });
  const project=bindProjection(rig,hair);
  const animated=new Set(rig.outlines?.map(f=>f.target)),eyes=[],liveEyes=[];
  for(const s of rig.eyes){
    const live=animated.has(s.aperture);
    const draw=bindEye(rest('eye',s),get,defs,fresh(),wrapBound,live);
    (live?liveEyes:eyes).push({parameter:s.parameter,draw});
  }
  const gaze=mountGaze(rig,get,defs,fresh,animated);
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
  const composite=mountComposites(svg,scopes,fresh);
  const crossings=mountCrossings(svg,model,get,defs,fresh,indexed,pixelRatio);
  const evaluate=poseEvaluator(model),sliders=bindSliders(model);
  function draw(pose,context={}) {
    const {occlusion=true}=context;
    materials.restore();
    const p=evaluate({...model.pose,...checkedPose(rig,pose)},context);
    context=sliders(p,context);
    const {bone,local,landmarks,strands,rootError,tipTravel:travel}=project(p);
    for(const {el,basis} of boneMembers)transform(el,toParent(bone,basis));
    for(const s of surfaces)s.elements.forEach((el,i)=>transform(el,toParent(local.get(s.id),s.bases[i])));
    hair.forEach(({el,basis},i)=>transform(el,mul(basis,mul(strands[i],invert(basis)))));
    let tipTravel=travel;
    for(const eye of eyes) eye.draw(p[eye.parameter]);
    const gazePositions=gaze(p);
    outlines?.(p);
    const physics=dynamics(p,context),modeled=modeling(p,context);
    for(const eye of liveEyes)eye.draw(p[eye.parameter]);
    gaze.sync?.(gazePositions);
    for(const curve of Object.values(modeled.curves))tipTravel=Math.max(tipTravel,curve.tipTravel);
    composite?.(p);
    return {pose:p,landmarks,gaze:gazePositions,rootError,tipTravel,modeling:modeled,physics,materials:materials.draw(p,context,modeled.slotTints),occlusion:mask(p,occlusion),crossings:crossings(p,occlusion===true),crossingIssues:crossings.issues,crossingCoverage:{...crossings.coverage}};
  }
  draw(model.pose);
  return {svg,get frame(){return crossings.frame();},draw};
}
