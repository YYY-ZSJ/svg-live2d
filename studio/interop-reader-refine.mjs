import {makeSkeleton} from './skeleton.mjs';
import {sourceSpaces} from './binding-anchors.mjs';
import {sampleSurface} from './surface-plan.mjs';
import {cageBasis} from './skin-surface.mjs';
import {at,unit,invert} from './geometry.mjs';
import {sample,documentSession} from './model.mjs';
import {propertiesAt} from './property-tracks.mjs';
import {cageBounds} from './skin-extend.mjs';
import {regularCage} from './keyforms.mjs';
import {spineTopology} from './spine-mesh.mjs';

export function subdivide(model,overlay=false){
  const session=documentSession(model);
  for(const {id,mesh} of model.rig.skins){
    if(!mesh)continue;
    const split={op:'skin.topology',id},edge=[mesh.triangles[0][0],mesh.vertices.length];
    const commands=[{...split,action:'splitFace',triangle:0,weights:[.35,.4,.25]},
      {...split,action:'splitEdge',edge,t:.3}];
    if(overlay)commands.push({op:'skin.retopology',id,preserveMotion:true,mesh:regularCage(...cageBounds(mesh.vertices),3,2)});
    session.dispatch({op:'batch',commands});
  }
}

// Spine orders perimeter vertices before interior points after a topology edit.
export function externalOrder(mesh){
  if(!mesh.refinements?.length)return;
  return spineTopology(mesh,mesh.vertices.map(([x,y])=>[x,-y])).order;
}

export function meshFrame(model,skin){
  const root=sourceSpaces(model.source.svg).get(skin.target).local;
  const record={root,rootInverse:invert(root),forms:[],skin,rest:skin.mesh.vertices,basis:cageBasis(skin.mesh)};
  return (pose,skeleton,offsets)=>{
    const result=sampleSurface(record,pose,skeleton,unit,{controls:new Map(),offsets});
    return result.posedVertices.map(p=>at(root,p));
  };
}

export function nativeMesh(model,clip,skin,deformId){
  const m={...model,animation:clip},solve=makeSkeleton(model.rig),vertices=meshFrame(model,skin);
  return time=>{
    const pose=sample(m,time),offsets=propertiesAt(m,time).deforms[deformId??skin.id];
    return vertices(pose,solve(pose),offsets);
  };
}

export function readMesh(core,input){
  const loader={newMeshAttachment:(_,id,path)=>new core.MeshAttachment(id,path)};
  return new core.SkeletonJson(loader).readSkeletonData(JSON.parse(JSON.stringify(input)));
}

export function spineMesh(core,skeleton,name,skin,[x,y]){
  const s=new core.Skeleton(skeleton),animation=skeleton.findAnimation(name);
  s.setSkinByName(skin);
  return t=>{
    s.setToSetupPose();animation.apply(s,0,t,false,[],1,core.MixBlend.replace,core.MixDirection.mixIn);
    s.updateWorldTransform(core.Physics?.update);
    const slot=s.slots[0],mesh=slot.getAttachment(),points=[];
    mesh.computeWorldVertices(slot,0,mesh.worldVerticesLength,points,0,2);
    return points.map((v,i)=>i%2?y-v:x+v);
  };
}
