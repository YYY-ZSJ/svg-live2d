import {outlineFields} from '../../ai-outline-fields.mjs';

const skin=['path647','path649'];
const hair=['path827','path829','path831','silk','silk2','path833'];
const clamp=t=>Math.max(0,Math.min(1,t));
const ease=t=>clamp(t)**2*(3-2*clamp(t));
const gate=(a,b,x)=>ease((x-a)/(b-a));

// 原稿正面宽 149，颌尖在 (254,314)。发帘与描边分别画过，需要同一映射。
function turn(x,y,k,id){
  const a=(x-254)*Math.sign(k),u=Math.abs(a),depth=(1-gate(22,115,u));
  const side=gate(-80,72,a);
  if(skin.includes(id)){
    const jaw=gate(224,314,y);
    return [k*((1-side)*13+side*(6+9*(1-gate(210,260,y)))+depth*(3+16*jaw)),Math.abs(k)*(-2.2*side+2*jaw)];
  }
  const fringe=gate(46,170,y)*(1-gate(230,317,y));
  const dx=fringe*(depth*22+gate(129,70,u)*(1-side)*4+3*side)+3*gate(70,92,y);
  return [k*dx,Math.abs(k)*fringe*(1.2-3.6*side)];
}

function tilt(x,y,k,id){
  const surface=1-gate(52,115,Math.abs(x-254));
  const jaw=gate(229,314,y);
  if(skin.includes(id))return [-(x-254)*jaw*Math.abs(k)*.05,k*(7-5*jaw)-4*jaw*Math.abs(k)];
  return [k*(x-254)*gate(50,205,y)*.024,k*(3+8*surface)*gate(39,163,y)*(1-gate(260,410,y))];
}

function follow(x,y,k,id){
  if(skin.includes(id))return [0,0];
  const lock=gate(245,470,y);
  const fringe=gate(121,204,y)*(1-gate(206,241,y))*gate(106,53,Math.abs(x-254));
  return [(lock*(x<254?18:15)+fringe*4)*k,(-1.7*lock+fringe)*Math.abs(k)];
}

export function contours(model){
  return outlineFields(model,[...skin,...hair],{yaw:turn,pitch:tilt,sway:follow},{digits:4});
}
