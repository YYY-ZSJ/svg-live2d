// Keep the original zero-based clock for both the vector solver and PCM mixer.
// A frame range never changes the meaning of explicitly supplied seconds.
export const mixRate=48000;

export function frameSlice(duration,{frameRange,fps=24,start,end,includeEnd,time,pose}={}){
  if(frameRange===undefined)return;
  if(!Array.isArray(frameRange)||frameRange.length!==2||!frameRange.every(Number.isSafeInteger)||
     frameRange[0]<0||frameRange[1]<=frameRange[0])
    throw Error('frameRange 需要零起的整数区间 [首帧,末帧之后]，不包含右端点');
  if(start!==undefined||end!==undefined||includeEnd||time!=null||pose!=null)
    throw Error('frameRange 不与 start、end、includeEnd 或单帧姿态同时使用');
  const [first,limit]=frameRange;
  if(!Number.isFinite(duration)||!Number.isFinite(fps)||!(fps>0)||(limit-1)/fps>=duration)
    throw Error('frameRange 超出影片，或主轴时长、帧率无效');
  const from=first/fps,to=Math.min(duration,limit/fps);
  if(to<=(limit-1)/fps||limit-first>1&&from>=(first+1)/fps)
    throw Error('主轴时钟无法区分相邻帧，请缩短起始时间或调整 fps');
  const offset=Math.round(from*mixRate),ticks=Math.round(to*mixRate)-offset;
  if(!Number.isSafeInteger(offset)||!Number.isSafeInteger(offset+ticks))
    throw Error('帧区间超出 48000 Hz 主轴时钟精度');
  return {first,start:from,end:to,count:limit-first,fps,offset,ticks};
}