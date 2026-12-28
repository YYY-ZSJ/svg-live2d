// Velocity retention is specified over 1/60 s, independent of the chosen update rate.
export const retentionRate=60;
export const stepDefaults={stiffness:100,retention:.85};
export const defaultStepRate=60;

export function capOffset(state,limit){
  const len=Math.hypot(...state.offset);
  if(len<=limit)return;
  state.offset=state.offset.map(n=>n*limit/len);
  const radial=Math.max(0,(state.speed[0]*state.offset[0]+state.speed[1]*state.offset[1])/limit**2);
  state.speed=state.speed.map((n,j)=>n-radial*state.offset[j]);
}

function moveAnchor(state,anchor,from,seconds,fraction,c){
  const travel=(c.speedLimit??Infinity)*seconds;
  for(let j=0;j<2;j++){
    const d=Math.max(-travel,Math.min(travel,anchor[j]-from[j]));
    state.offset[j]-=d*c.inertia*fraction;
  }
}

function integrate(state,c,force,tick,limit){
  // Split stiff steps before the symplectic Euler stability boundary.
  const count=Math.max(1,Math.ceil(tick*Math.sqrt(c.stiffness/c.mass)));
  const dt=tick/count,retain=c.retention**(dt*retentionRate);
  for(let i=0;i<count;i++){
    for(let j=0;j<2;j++){
      state.speed[j]+=(force[j]-c.stiffness*state.offset[j])*dt/c.mass;
      state.offset[j]+=state.speed[j]*dt;
      state.speed[j]*=retain;
    }
    capOffset(state,limit);
  }
}

const point=()=>({offset:[0,0],speed:[0,0]});
const copy=p=>({offset:p.offset.slice(),speed:p.speed.slice()});

// The pivot measures translation. A second point also sees rotation and stretch.
// Move both with the animated bone between force ticks, including fractional seeks.
export function stepSpring(c,tip,base,force,prev,{seconds,time},limit){
  const reset=!prev?.base||c.reset!==prev.token||
    Math.hypot(tip[0]-prev.tip[0],tip[1]-prev.tip[1])>(c.resetDistance??4*limit);
  const state={tip,base,force,token:c.reset,reset,elapsed:0,...(reset?point():copy(prev)),
    pivot:reset?point():copy(prev.pivot)};
  if(reset)return state;
  const rate=c.rate??defaultStepRate,tick=1/rate;
  // Authoring ticks stay on the absolute timeline, including after a reset.
  // The live API has no global playhead and instead carries its remainder.
  const start=time===undefined?prev.elapsed:time-seconds;
  const index=t=>Math.floor(t*rate+1e-9);
  const end=start+seconds;
  let last=start;
  function moveUntil(t){
    if(t<=last)return;
    const fraction=(t-last)/seconds;
    moveAnchor(state,tip,prev.tip,seconds,fraction,c);
    moveAnchor(state.pivot,base,prev.base,seconds,fraction,c);
    capOffset(state,limit);
    capOffset(state.pivot,limit);
    last=t;
  }
  for(let k=index(start)+1;k<=index(end);k++){
    moveUntil(Math.min(end,k/rate));
    integrate(state,c,force,tick,limit);
    integrate(state.pivot,c,force,tick,limit);
  }
  moveUntil(end);
  state.elapsed=Math.max(0,end-index(end)/rate);
  return state;
}
