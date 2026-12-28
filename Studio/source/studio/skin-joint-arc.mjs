import {at,invert,mul,smooth} from './geometry.mjs';
import {normalizedWeights} from './skin-weights.mjs';
import {restBoneFrames} from './skeleton.mjs';

export function checkJointArc(skin,bones){
  const joint=skin.foldGuard?.joint;if(!joint)return;
  const child=bones.find(b=>b.id===joint.bone),parent=bones.find(b=>b.id===child?.parent);
  if(!child||!parent||!(Number.isFinite(joint.span)&&joint.span>0&&joint.span<=Math.min(parent.length,child.length))||
     !skin.vertexWeights||Math.abs(child.y)>1e-5||Math.abs(child.angle)>1e-5||child.x<=0)
    throw Error('弧弯需要静止同向的父子骨、逐点权重和不超过两段骨长的正半径 '+skin.id);
}

// A circular fillet tangent to both rigid limbs. Signed radius keeps the
// inner and outer fibres on the same side across positive and negative bends.
export function jointArc(r,bones){
  const {bone,span}=r.skin.foldGuard.joint;
  const {world,byId}=restBoneFrames(bones),parent=byId.get(bone).parent;
  const bind=world.get(bone),toJoint=mul(invert(bind),r.root),fixed=new Set(r.skin.foldGuard.pins);
  const pair=r.skin.vertexWeights.map(row=>{
    const weights=normalizedWeights(row);
    return [parent,bone].map(id=>Object.hasOwn(weights,id)?weights[id]:0);
  });
  const near=(a,b)=>Math.abs(a-b)<1e-5;
  return (skeleton,local)=>{
    const base=skeleton.delta.get(parent),tip=skeleton.delta.get(bone);
    if(skeleton.projected&&Math.abs(base[0]*base[3]-base[1]*base[2])<1e-9)return null;
    const relative=mul(invert(bind),mul(invert(base),mul(tip,bind)));
    const angle=Math.atan2(relative[1],relative[0]),magnitude=Math.abs(angle);
    // Translated, scaled or sheared joints retain their authored matrix skinning.
    if(!near(relative[4],0)||!near(relative[5],0)||!near(relative[0],relative[3])||
       !near(relative[1],-relative[2])||!near(Math.hypot(relative[0],relative[1]),1))return null;
    const blend=smooth(magnitude/(Math.PI/2));
    if(!blend)return null;
    const a=local(base),b=local(tip);
    const radius=span/Math.tan(angle/2),fromJoint=mul(a,mul(r.rootInverse,bind));
    return (p,i,linear)=>{
      if(fixed.has(i))return linear;
      const [u,v]=pair[i];
      if(!u&&!v)return linear;
      const [x,y]=at(toJoint,p);
      if(x<=-span||x>=span)return linear;
      const theta=(x+span)*angle/(2*span),offset=radius-y;
      const q=at(fromJoint,[-span+offset*Math.sin(theta),y+offset*(1-Math.cos(theta))]);
      // Replace only the two joint contributions. Other bones, per-bone
      // bind offsets and animated corrections are already included in linear.
      const pa=at(a,p),pb=at(b,p);
      return [linear[0]+blend*(u*(q[0]-pa[0])+v*(q[0]-pb[0])),
        linear[1]+blend*(u*(q[1]-pa[1])+v*(q[1]-pb[1]))];
    };
  };
}
