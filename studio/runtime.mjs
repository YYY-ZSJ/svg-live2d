import {unit,mul,invert,at,rotate,surfaceMatrix,strandMatrix,smooth} from './geometry.mjs';
import {element,wrap,transform,importDrawing} from './svg-dom.mjs';
import {bindEye} from './eyelids.mjs';
import {checkedPose,indexTree} from './model.mjs';
import {sourceSpaces,resolveRest} from './binding-anchors.mjs';
import {mountModeling} from './modeling-runtime.mjs';
import {mountDynamics} from './dynamics.mjs';
import {collectDrawIslands} from './draw-islands.mjs';

// Express the animated fringe in the affected orbit's local space. The common head bone cancels.
function bindOcclusion(rules, surfaces, get, defs, fresh) {
  const records=rules.map(rule=>{
    const surface=surfaces.find(s=>s.id===rule.regionSurface);
    if(!surface || surface.targets.some(id=>!get(rule.subject).contains(get(id)))) throw Error('遮挡区域不属于目标部件');
    const id=fresh(), bounds={x:'-100%',y:'-100%',width:'300%',height:'300%'};
    const mask=element('mask',{id,maskUnits:'userSpaceOnUse',...bounds});
    mask.append(element('rect',{...bounds,fill:'white'}));defs.append(mask);
    const clipId=fresh(), clip=element('clipPath',{id:clipId,clipPathUnits:'userSpaceOnUse'});
    const [x,y,width,height]=rule.region, box=element('rect',{x,y,width,height});
    clip.append(box);defs.append(clip);
    const patch=element('g',{'clip-path':'url(#'+clipId+')'});
    const use=element('use',{href:'#'+rule.foreground,style:'filter:brightness(0)'});
    patch.append(use);mask.append(patch);return {rule,id,nodes:surface.elements,use,patch};
  });
  return (pose,planes,enabled)=>records.map(({rule,id,nodes,use,patch})=>{
    const w=enabled?smooth((pose[rule.driver]*rule.direction-rule.start)/(rule.full-rule.start)):0;
    for(const el of nodes) {
      if(w) el.setAttribute('mask','url(#'+id+')');else el.removeAttribute('mask');
    }
    if(w) {
      patch.setAttribute('opacity',enabled==='white-matte'?0:w);
      transform(use,mul(invert(planes.get(rule.regionSurface)),planes.get(rule.foregroundSurface)));
    }
    return w;
  });
}
export function mountDrawing(host,model) {
  const rig=model.rig, svg=importDrawing(host,model.source.svg,model.view);
  const get=id=>{const n=svg.getElementById(id);if(!n) throw Error('绑定缺少 SVG 对象 '+id);return n;};
  const indexed=indexTree(model.source.svg);
  let restSpaces;
  const rest=(kind,s)=>s.anchors?resolveRest(kind,s,indexed,restSpaces??=sourceSpaces(model.source.svg)):s;
  const localSpace=el=>{
    const m=svg.getScreenCTM().inverse().multiply(el.getScreenCTM());
    return [m.a,m.b,m.c,m.d,m.e,m.f];
  };
  const toParent=(matrix,basis)=>mul(invert(basis),mul(matrix,basis));
  const defs=element('defs');svg.prepend(defs);
  let seq=0;const fresh=()=>{let id;do{id='studio-runtime-'+(++seq);}while(svg.getElementById(id));return id;};
  const boneMembers=(rig.bone?.members??[]).map(id=>{const el=wrap(get(id));return {el,basis:localSpace(el)};});
  const islands=collectDrawIslands(svg,rig,get);
  const surfaces=rig.surfaces.map(s=>({...s,elements:islands.has(s.id)?[islands.get(s.id)]:s.targets.map(id=>wrap(get(id)))}));
  for(const s of surfaces) s.bases=s.elements.map(localSpace);
  const hair=rig.strands.map(def=>{
    const s=rest('strand',def),node=get(s.target),el=wrap(node);
    return {...s,el,basis:mul(invert(localSpace(el)),localSpace(node))};
  });
  const eyes=rig.eyes.map(s=>({parameter:s.parameter,draw:bindEye(rest('eye',s),get,defs,fresh())}));
  const mask=bindOcclusion(rig.occlusion,surfaces,get,defs,fresh);
  const modeling=mountModeling(svg,model),dynamics=mountDynamics(svg,model);
  function draw(pose,context={}) {
    const {occlusion=true}=context;
    const p={...model.pose,...checkedPose(rig,pose)};
    const bone=rig.bone?rotate(rig.bone.pivot,p[rig.bone.roll]):unit;
    for(const {el,basis} of boneMembers) transform(el,toParent(bone,basis));
    const planes=new Map(surfaces.map(s=>[s.id,surfaceMatrix(rig.projection,s,p)])), landmarks={};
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
    const modeled=modeling(p,context),physics=dynamics(p,context);
    return {pose:p,landmarks,rootError,tipTravel,modeling:modeled,physics,occlusion:mask(p,planes,occlusion)};
  }
  draw(model.pose);
  return {svg,draw};
}
