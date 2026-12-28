import {at,invert,rad} from './geometry.mjs';
import {aimWorld,bearing,degrees,localDirection,setWorldPose,shortest} from './skeleton-transform.mjs';

const clamp=v=>Math.max(0,Math.min(1,v));
const scaleOf=m=>Math.hypot(m[0],m[1]);
const reflected=m=>m[0]*m[3]<m[1]*m[2];
const chain=c=>c.rotate==='chain'||c.rotate==='chainScale';

function sampleChain(c,guide,bones,driver,world){
  const factor=guide.length/100;
  const step=(c.spacing??0)+driver(c.drivers?.spacing);
  const scales=c.bones.map(id=>world?scaleOf(world.get(id)):1);
  const lengths=c.bones.map((id,i)=>bones.get(id).length*scales[i]);
  const total=(c.fitLast?lengths:lengths.slice(0,-1)).reduce((a,b)=>a+b,0);
  let distance=((c.position??0)+driver(c.drivers?.position))*(c.positionMode==='percent'?factor:1);
  const poses=c.bones.map((id,i)=>{
    const result=guide.sample(distance),spacing=c.scaleSpacing?step*scales[i]:step;
    switch(c.spacingMode){
      case 'percent':distance+=step*factor;break;
      case 'proportional':distance+=total?step*factor*lengths[i]/total:0;break;
      case 'length':distance+=spacing+lengths[i];break;
      default:distance+=spacing;
    }
    return {id,...result};
  });
  return {poses,tip:c.fitLast&&chain(c)?guide.sample(distance):null};
}

// Inherited mode evaluates each follower in its parent's updated coordinates.
function inherited(targets,mix,c){
  return (b,local,parent,axes)=>{
    const target=targets.get(b.id);if(!target)return;
    if(mix.x||mix.y){
      const p=at(invert(parent),target.point);
      local.x+=(p[0]-local.x)*mix.x;local.y+=(p[1]-local.y)*mix.y;
    }
    if(target.span){
      const length=Math.hypot(...localDirection(axes,b,...target.span));
      local.scaleX+=mix.rotate*(Math.sign(local.scaleX)*length/b.length-local.scaleX);
    }
    if(c.rotate!=='none')aimWorld(local,axes,target.angle,mix.rotate,b);
  };
}

// Rotate both axes by the same world angle, stretching just the longitudinal
// axis. No division by a parent scale is needed to compute the visible pose.
function direction(m,reference,sampled){
  if(m[0]||m[1]||!reference)return bearing(m);
  const heading=bearing(reference);
  if(!sampled)return heading;
  // In fixed-table mode the x coordinate is a sum of two signed zeros.
  // Recover those signs before atan2, even if an earlier matrix product
  // or a JSON round trip collapsed both values to +0.
  const angle=Math.fround(rad(heading)),y=Math.sin(angle)*0;
  return bearing([Math.cos(angle)*0+y,y]);
}
function place(m,b,target,mix,c,reference){
  const len=b.length*scaleOf(m);
  const scale=target.span&&len?1-mix.rotate+mix.rotate*Math.hypot(...target.span)/len:1;
  const axis=scale===0?[0,0]:m;
  const angle=direction(axis,reference,c.guide?.sampling==='sampled');
  const turn=c.rotate==='none'?0:rad(shortest(target.angle-angle))*mix.rotate;
  const cos=Math.cos(turn),sin=Math.sin(turn);
  return [(cos*m[0]-sin*m[1])*scale,(sin*m[0]+cos*m[1])*scale,
    cos*m[2]-sin*m[3],sin*m[2]+cos*m[3],
    m[4]+mix.x*(target.point[0]-m[4]),m[5]+mix.y*(target.point[1]-m[5])];
}

export function pathTargets(c,guide,bones,driver,world,signs,solved){
  const grouped=c.space==='world'||c.space==='display';
  const {poses,tip}=sampleChain(c,guide,bones,driver,grouped?world:null);
  const weight=c.mix??1,x=clamp((c.translateMix??1)+driver(c.drivers?.translateMix));
  const mix={x:x*weight,y:clamp((c.translateMixY??x)+driver(c.drivers?.translateMixY))*weight,
    rotate:clamp((c.rotateMix??1)+driver(c.drivers?.rotateMix))*weight};
  const offset=(c.angleOffset??0)*(c.angleBone&&reflected(world.get(c.angleBone))?-1:1);
  const targets=new Map(),matrices=grouped?new Map():null;
  for(const [i,v] of poses.entries()){
    const next=poses[i+1]??tip;
    if(chain(c)&&next){
      const dx=next.point[0]-v.point[0],dy=next.point[1]-v.point[1];
      // With a sampled guide two distinct distances can round to the
      // same point. The chord then has a zero heading, unlike a zero step.
      const chord=c.guide?.sampling==='sampled'&&next.distance!==v.distance;
      if(chord||Math.hypot(dx,dy)>1e-10){
        v.angle=degrees(Math.atan2(dy,dx));
        if(c.rotate==='chainScale')v.span=[dx,dy];
      }
    }
    v.angle+=offset;
    if(!grouped){targets.set(v.id,v);continue;}
    const b=bones.get(v.id),m=world.get(v.id);
    matrices.set(v.id,place(m,b,v,mix,c,solved?.get(v.id)));
    if(c.connect&&c.rotate==='chain'&&next&&!offset){
      const d=rad(v.angle),length=scaleOf(m)*b.length;
      const end=[v.point[0]+Math.cos(d)*length,v.point[1]+Math.sin(d)*length];
      next.point=next.point.map((x,k)=>x+(end[k]-x)*mix.rotate);
    }
  }
  const apply=grouped?(b,p,parent)=>{
    const m=matrices.get(b.id);
    if(m)setWorldPose(b,p,parent,signs,m);
  }:inherited(targets,mix,c);
  const report={path:c.path,...(guide.points?{points:guide.points}:{}),closed:guide.closed,length:guide.length,targets:poses};
  return {apply,matrices,report};
}
