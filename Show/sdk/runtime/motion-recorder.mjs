// Keep real sample times. A slow renderer must not fabricate missing poses,
// and stopping between two capture ticks still keeps the last observed pose.
export function motionRecorder(parameters,{channels,bones=false,springs=false,fps}={}){
  if(fps!==undefined&&(!Number.isFinite(fps)||fps<=0))throw Error('录制帧率应为正数');
  if(channels!==undefined&&(!Array.isArray(channels)||(!channels.length&&!bones&&!springs)||
     channels.some(id=>typeof id!=='string'||!Object.hasOwn(parameters,id))))
    throw Error('录制至少需要一个有效参数');
  const ids=channels&&[...new Set(channels)],frames=[];
  const tickTolerance=1e-9; // Rounding at an exact grid boundary, in ticks.
  let lastTick=-1;
  function store(time,report){
    const pose=ids?Object.fromEntries(ids.map(id=>[id,report.pose[id]])):{...report.pose};
    const frame={time,pose};
    if(bones){
      const {solvedBones,bones,properties}=report.modeling;
      frame.bones=structuredClone(solvedBones??bones);
      if(properties?.projection)frame.projection=structuredClone(properties.projection);
    }
    if(springs)frame.physics=Object.fromEntries((report.physics??[]).map(s=>[s.id,s.offset]));
    if(frames.at(-1)?.time===time)frames.pop();
    frames.push(frame);
  }
  function capture(time,report){
    if(fps){
      const ticks=(time-(frames[0]?.time??time))*fps;
      const tick=Math.floor(ticks+tickTolerance);
      if(tick===lastTick&&time!==frames.at(-1)?.time)return;
      lastTick=tick;
    }
    store(time,report);
  }
  function finish(time,report){
    if(frames.length&&time>frames.at(-1).time)store(time,report);
    return frames;
  }
  return {capture,finish,get length(){return frames.length;}};
}
