// Times are non-negative. In positive IEEE 754 order one bit step is one clock tick.
export function neighbor32(t,delta){
  const f=new Float32Array([t===0?0:t]);
  new Uint32Array(f.buffer)[0]+=delta;
  return f[0];
}

export function inwardTime32(time,left){
  const near=Math.fround(time);
  if(left?near<time:near>time)return neighbor32(time,left?1:-1);
  return near;
}
