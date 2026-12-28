import {rad,smooth} from './geometry.mjs';
import {gridSkin} from './material-grid.mjs';

const origin=[240,250];
const angles=Array.from({length:49},(_,i)=>i*7.5);
const fade=(v,lo,hi)=>1-smooth((v-lo)/(hi-lo));
const shape=(x,width=1,opacity=1,y=0,height=1)=>({move:[x,y],scale:[width,height],opacity});
// The visible contour closes under the near lock as the face turns out of view.
function temple(p,x){return x*(1-p.cover)+p.cover*p.d*(21+124*Math.max(0,-p.c));}

function pose(deg){
  const a=deg>180?deg-360:deg,u=Math.abs(a),d=Math.sign(a),t=rad(a);
  return {a,u,d,c:Math.cos(t),s:Math.sin(t),profile:smooth(u/90),cover:smooth((u-90)/26)};
}

function wrapLapel(rig,add){
  const skin=gridSkin(rig,'lapel',[140,390,200,150],12,10);
  rig.skins.push(skin);
  add('lapel',[240,450],({a,u,profile})=>{
    const offsets=skin.mesh.vertices.map(([x,y])=>{
      const r=104+Math.max(0,y-422)*.7;
      const rim=Math.min(r,66+(y-390)*.94);
      const arc=Math.asin((x-240)/r)+rad(a);
      const z=Math.sin(Math.max(-Math.PI/2,Math.min(Math.PI/2,arc)));
      // Keep a sliver of the original width at the silhouette so hidden faces stay oriented.
      return [.99*(240+(r+(rim-r)*profile)*z-x),0];
    });
    return {offsets,opacity:fade(u,90,111)};
  });
}

function faceContour(rig,add){
  const skin=gridSkin(rig,'jaw',[94,82,292,325],4,14);
  rig.skins=[skin];
  add('jaw',origin,p=>{
    const {d,u,profile,cover}=p;
    const offsets=skin.mesh.vertices.map(([x,y])=>{
      const chin=smooth((y-255)/147);
      const cheek=smooth((y-258)/27)*fade(y,294,328);
      const shift=30+61*chin+5*cheek+23*fade(y,160,233);
      const width=(1-(.38+.1*chin)*profile)*(1-cover)+.02*cover;
      const dx=(x-240)*(width-1)+temple(p,d*profile*shift);
      const lift=profile*(66*fade(y,96,223)-13*chin);
      return [dx,lift+(250-y-lift)*cover*.38];
    });
    return {offsets,opacity:fade(u,110,118)};
  });
  add('nose',[240,294],({s,u})=>shape(116*s,1-.6*Math.abs(s),fade(u,53,74)));
  add('mouth',[240,329],p=>shape(temple(p,106*p.s),Math.max(.02,(1-.57*p.s*p.s)*(1-p.cover)),fade(p.u,104,111),-3*p.s*p.s-30*p.cover));
  for(const [side,sign] of [['L',1],['R',-1]]){
    add('bridge'+side,[354,285],p=>{
      const angle=p.a*sign;
      const scale=Math.max(.04,smooth((angle-53)/26)*(1-p.cover));
      return shape(temple(p,sign*114)*sign-114+3*fade(angle,60,85),scale,smooth((angle-51)/12)*fade(angle,100,111),-14*p.cover,1-.36*p.cover);
    });
  }
}

function sideFeatures(add,side,sign){
  // Both eyes use their own local positive X toward the nose.
  function eye(p){
    const {a,s,c}=p,azimuth=sign*a,near=azimuth>=0;
    const shift=54+sign*temple(p,-sign*54*c+88*s);
    const width=near?Math.max(.025,(.5+.5*c+.1*s*sign)*fade(azimuth,90,109)):Math.max(.025,c-.64*Math.abs(s));
    return shape(shift,width,near?fade(azimuth,103,111):fade(-azimuth,48,57),-1.3*s*s,.54+.46*Math.sqrt(width));
  }
  add('eye'+side,[0,0],eye);
  add('brow'+side,[0,0],p=>({...eye(p),angle:-p.s*sign*8}));
  add('cheek'+side,[240-sign*79,287],({a,s,c})=>{
    const front=a*sign>=0;
    return shape(sign*79*(1-c)+62*s,front?1-.23*Math.abs(s):Math.max(.06,c-.37*Math.abs(s)),
      front?fade(a*sign,92,111):fade(-a*sign,41,55));
  });
  add('ear'+side,[0,0],({a,s,c})=>shape(135*(1-c)-sign*40*s,.04+.96*(a*sign>0?fade(sign*a,108,149):fade(-sign*a,10,35)),
    a*sign>0?fade(sign*a,138,150):fade(-sign*a,24,35)));
  add('sideHair'+side,[0,0],({a,c,s})=>{
    const near=a*sign>=0;
    return shape(124*(1-c)+s*sign*(near?9:72),near? .04+.96*fade(a*sign,112,152):.03+.97*fade(-a*sign,13,51),
      near?fade(a*sign,144,153):fade(-a*sign,43,51),s*s*8);
  });
}

export function lanternPose(rig){
  function add(target,pivot,key){
    const axes=[{parameter:'turn',keys:angles,repeat:true}];
    const keys=angles.map(deg=>({at:[deg],value:key(pose(deg))}));
    rig.forms.push({id:'orbit-'+target,target,pivot,axes,keys});
  }
  faceContour(rig,add);wrapLapel(rig,add);
  sideFeatures(add,'L',1);sideFeatures(add,'R',-1);
  // Recede behind the chin at profile, then open out into the back view.
  for(const id of ['backHair','crown'])add(id,origin,({s,u})=>{
    const narrow=s*s*fade(u,80,126);
    return shape(-55*s*narrow,1-.3*narrow);
  });
  add('hairline',origin,({s,u})=>shape(59*s,1-.21*Math.abs(s),fade(u,18,49)));
  add('fringe',origin,({s,d,u,profile})=>{
    const after=smooth((u-85)/60);
    return shape(72*s+d*41*after,1-.4*profile-.34*after,fade(u,107,132),6*s*s,1-.32*after);
  });
  add('star-clasp',[108,177],({a,c,s})=>shape(132*(1-c)+53*s,Math.max(.025,Math.min(1,1.5*Math.cos(rad(a-53)))),
    a>0?fade(a,132,145):fade(-a,30,38),7*s*s));
  add('nape',origin,({d,u,c})=>{
    const width=Math.max(.005,(1-c)*.5+.145*smooth((u-90)/50)*fade(u,140,180));
    const out=shape(-164*d*(1-width),width,smooth((u-13)/13));
    out.scale[1]=.55+.45*Math.sqrt(width);
    return out;
  });
  add('shoulders',origin,({s})=>shape(0,1-.37*s*s));
  add('compass',[240,482],({s,c,u})=>shape(-152*s,Math.max(.03,-c),smooth((u-90)/9)));
}
