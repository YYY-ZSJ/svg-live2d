// 链接只影响首次打开的视图。脏值、重复值和越界值一律沿用原有起播方式。
export function openingTime(options,duration){
  const values=options.getAll('time');
  if(values.length!==1||!/^(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i.test(values[0]))return;
  const time=Number(values[0]);
  if(Number.isFinite(time)&&time<=duration)return time;
}

export function openingFrame(options,frames){
  const values=options.getAll('frame');
  if(values.length!==1||!/^\d+$/.test(values[0]))return;
  const frame=Number(values[0]);
  if(Number.isSafeInteger(frame)&&frame<frames)return frame;
}

// The templates reveal their first content with the mounted pose. RAF alone
// may run several times while the GPU is still presenting that same frame.
const missingPaintTimeoutMs=2500; // An empty transparent stage may never report content.
export function startAfterPaint(schedule,begin){
  const reportsPaint=globalThis.PerformanceObserver?.supportedEntryTypes?.includes('paint');
  const deadline=performance.now()+missingPaintTimeoutMs;
  function check(){
    if(reportsPaint&&performance.now()<deadline&&!performance.getEntriesByName('first-contentful-paint','paint').length){
      schedule(check);
    }else begin();
  }
  schedule(check);
}
