import {foldAngle} from './skeleton-reach.mjs';
import {mul,rad,unit} from './geometry.mjs';
import {aimWorld,bearing,keepsLength,localDirection,poseFrame,degrees,inheritedAxes,poseAxes,relativeBone,shortest} from './skeleton-transform.mjs';

// Axial rigs keep the authored lateral joint offset at effectively uniform
// scale. Tiny interpolation noise must not jump the elbow onto the X axis.
const uniformAxisTolerance=1e-4;

// Extend the true joint-to-joint line, even if it is oblique to the local X axis.
// Applying stretch in the link basis keeps the perpendicular area compensation
// continuous through the vertical and through reflections.
function scaleReach(a,c,ratio,mix,link){
  const along=1+mix*(Math.max(1e-4,ratio)-1);
  const across=c.preserveVolume?1/along:c.uniform?along:1;
  if(!link?.y||along===across){
    a.scaleX*=along;a.scaleY*=across;return;
  }
  const d=Math.hypot(link.x,link.y),x=link.x/d,y=link.y/d,k=along-across;
  const stretch=[across+k*x*x,k*x*y,k*x*y,across+k*y*y,0,0];
  const adjusted=mul(poseAxes(a),stretch);
  const next=relativeBone(a,null,unit,adjusted,Math.sign(a.scaleX),1);
  for(const key of ['angle','scaleX','scaleY','shear'])a[key]=next[key];
}

export function solveIK(c,byId,local,world,target,signs) {
  const [firstId,secondId]=c.bones, first=byId.get(firstId), a=local.get(firstId);
  const parent=world.get(first.parent)??unit,axes=inheritedAxes(parent,first.inherit,signs.get(first.parent));
  const origin=world.get(firstId),dx=target[0]-origin[4],dy=target[1]-origin[5],mix=c.mix??1;
  if(!mix)return;
  const direction=localDirection(axes,first,dx,dy),distance=Math.hypot(...direction)/Math.abs(a.scaleX);
  if (!secondId) {
    if(c.stretch&&distance>first.length||c.compress&&distance<first.length)scaleReach(a,c,distance/first.length,mix);
    if(Math.hypot(dx,dy)>1e-10)aimWorld(a,axes,bearing([dx,dy]),mix,first);
    return;
  }
  const second=byId.get(secondId),b=local.get(secondId);
  const axial=c.solver==='axis',delta=Math.abs(Math.abs(a.scaleX)-Math.abs(a.scaleY));
  const uneven=delta>=uniformAxisTolerance;
  const basis=axial&&delta&&!uneven?{...a,scaleY:Math.sign(a.scaleY)*Math.abs(a.scaleX)}:a;
  if(axial&&(c.stretch||uneven)&&Math.abs(b.x)>1e-9)b.y=0;
  const link=Math.hypot(b.x,b.y);
  if (link<=1e-9) throw Error('IK 的两个骨根重合 '+c.id);
  const tip=second.length*Math.abs(b.scaleX);
  const {turn,reach}=foldAngle(c,basis,b,link,tip,distance);
  const secondAngle=Math.atan2(b.y,b.x)+(c.bend??1)*turn;
  const x=b.x+tip*Math.cos(secondAngle),y=b.y+tip*Math.sin(secondAngle);
  const extend=c.stretch&&(!axial||!uneven&&!(c.softness>0));
  if(extend&&distance>reach)scaleReach(a,c,distance/reach,mix,{x,y});
  const bendAngle=bearing([basis.scaleX*x+basis.scaleY*Math.tan(rad(basis.shear))*y,basis.scaleY*y]);
  if(keepsLength(first.inherit)){
    const [u,v,x,y]=poseFrame(axes,first,a.angle),side=Math.sign(u*y-v*x);
    aimWorld(a,axes,bearing([dx,dy])-side*bendAngle+(a.scaleX<0?180:0),mix,first);
  }else a.angle+=shortest(bearing(direction)-bendAngle-a.angle)*mix;
  b.angle+=shortest(degrees(secondAngle)-(b.scaleX<0?180:0)-b.angle)*mix;
}
