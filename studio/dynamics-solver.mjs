// State is angular position (degrees) and angular velocity (degrees per second).
// Each interval integrates the linear spring exactly for a linearly changing input.
export const physicsHz=120;
const checkpointTicks=physicsHz;

export function transition(w,z,dt) {
  const a=z*w;
  let c,s;
  if (z<1) {
    const b=w*Math.sqrt(1-z*z), e=Math.exp(-a*dt);
    c=e*Math.cos(b*dt);s=e*Math.sin(b*dt)/b;
  } else if (z===1) {
    c=Math.exp(-a*dt);s=dt*c;
  } else {
    const b=w*Math.sqrt(z*z-1), slow=Math.exp((-a+b)*dt), fast=Math.exp((-a-b)*dt);
    c=(slow+fast)/2;s=(slow-fast)/(2*b);
  }
  return [c+a*s,s,-w*w*s,c-a*s];
}

export function advance([x,v], q0,q1,dt, H, drag) {
  const rate=(q1-q0)/dt, e=x-q0+drag*rate, u=v-rate;
  return [q1-drag*rate+H[0]*e+H[1]*u,rate+H[2]*e+H[3]*u];
}

export function liveSpring(spring){
  const w=2*Math.PI*spring.frequency,z=spring.damping;
  const local={};
  return (input,dt,reset=false,memory=local)=>{
    const q=input*spring.gain;
    if(!memory.state||reset)memory.state=[q,0];
    else if(dt>0)memory.state=advance(memory.state,memory.previous,q,dt,transition(w,z,dt),2*z/w);
    memory.previous=q;return memory.state[0];
  };
}

export function springPlayhead(spring,duration,driverAt) {
  const w=2*Math.PI*spring.frequency, z=spring.damping, drag=2*z/w;
  const step=1/physicsHz, H=transition(w,z,step), q=t=>driverAt(t)*spring.gain;
  let tick=0, state, checkpoints=new Map();

  function integrate(x,from,to,remember) {
    let previous=q(from*step);
    for (let i=from+1;i<=to;i++) {
      const next=q(i*step);
      x=advance(x,previous,next,step,H,drag);previous=next;
      if (remember && i%checkpointTicks===0) checkpoints.set(i,x);
    }
    return x;
  }
  function remainder(x,tickNumber,t) {
    const base=tickNumber*step, dt=t-base;
    if (dt<=1e-12) return x;
    const next=Math.min(duration,(tickNumber+1)*step), from=q(base);
    const partial=from+(q(next)-from)*dt/(next-base);
    return advance(x,from,partial,dt,transition(w,z,dt),drag);
  }
  function initial() {
    if (spring.initial!=='cycle') return [q(0),0];
    // The forced cycle maps a state to M*state+b. Its fixed point is the periodic initial state.
    const endTick=Math.floor(duration*physicsHz);
    const b=remainder(integrate([0,0],0,endTick,false),endTick,duration);
    const [a,h,j,d]=transition(w,z,duration), det=(1-a)*(1-d)-h*j;
    if (!Number.isFinite(det) || det===0) throw Error('当前周期和弹性设置无法求稳定循环初态');
    return [((1-d)*b[0]+h*b[1])/det,(j*b[0]+(1-a)*b[1])/det];
  }
  function reset() {tick=0;state=undefined;checkpoints.clear();}
  function sample(seconds) {
    if (!Number.isFinite(seconds)) throw Error('物理时间无效');
    const t=Math.max(0,Math.min(seconds,duration)), goal=Math.floor(t*physicsHz);
    if (!state) {state=initial();checkpoints.set(0,state);}
    if (goal<tick) {
      tick=goal-goal%checkpointTicks;state=checkpoints.get(tick);
    }
    state=integrate(state,tick,goal,true);tick=goal;
    const [position,velocity]=remainder(state,tick,t), input=q(t), raw=position-input;
    return {position,velocity,input,offset:Math.max(-spring.limit,Math.min(spring.limit,raw))};
  }
  return {sample,reset};
}
