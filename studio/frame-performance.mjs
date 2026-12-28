// Separate synchronous pose evaluation from time between painted-frame opportunities.
export async function measureFrames({seek,svg,duration,frames=120,warmup=30}) {
  if(!Number.isInteger(frames)||frames<2||frames>10000||!Number.isInteger(warmup)||warmup<0||warmup>1000)throw Error('测量至少需要两帧，预热与测量帧数需在允许范围内');
  const nextFrame=()=>new Promise(resolve=>requestAnimationFrame(resolve));
  const intervals=[],evaluation=[];
  let previous,maxNodes=0,peakAt=0;
  for(let i=-warmup;i<frames;i++){
    const frameTime=await nextFrame(),sample=((i%frames)+frames)%frames,time=duration*sample/(frames-1);
    if(i>=0&&previous!==undefined)intervals.push(frameTime-previous);
    previous=frameTime;
    const start=performance.now();
    seek(time);
    if(i>=0){
      evaluation.push(performance.now()-start);
      const n=svg().getElementsByTagName('*').length;
      if(n>maxNodes){maxNodes=n;peakAt=time;}
    }
  }
  function stats(values){
    const sorted=[...values].sort((a,b)=>a-b);
    const quantile=p=>sorted[Math.ceil(sorted.length*p)-1];
    return {samples:sorted.length,medianMs:quantile(.5),p95Ms:quantile(.95),p99Ms:quantile(.99),maxMs:sorted.at(-1)};
  }
  const {width,height}=svg().getBoundingClientRect();
  return {frames,warmup,duration,viewportCSS:[width,height],dpr:devicePixelRatio,evaluation:stats(evaluation),
    frameInterval:stats(intervals),peakSvgDescendants:maxNodes,peakAt,visibility:document.visibilityState};
}
