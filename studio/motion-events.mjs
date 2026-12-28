import {sineFade} from './motion-channel-mix.mjs';

// Transport intervals use elapsed seconds before the master clock wraps.
const compare=(a,b)=>Math.abs(a-b)<=8*Number.EPSILON*Math.max(1,Math.abs(a),Math.abs(b))?0:Math.sign(a-b);
const integerEdge=n=>compare(n,Math.round(n))===0?Math.round(n):n;
const limit=10000;
const tooMany=()=>{throw Error('事件查询超出单次 10000 个，按较短时间段查询');};

// Find all instances of a clip key in a restricted section of one layer.
export function clipHits(layer,key,clip,low,high,visit) {
  const {duration,mix}=clip;
  const threshold=layer.eventMinWeight??0;
  if(!layer.enabled||!layer.weight||threshold>layer.weight)return;
  const ratio=threshold/layer.weight;
  const fraction=mix||layer.fadeCurve==='sine'?Math.acos(1-2*ratio)/Math.PI:ratio;
  low=Math.max(low,layer.start+layer.fadeIn*fraction);
  high=Math.min(high,layer.end-layer.fadeOut*fraction);
  if(compare(low,high)>0)return;
  const phase=t=>(layer.offset+(t-layer.start)*layer.rate-key.time)/duration;
  const range=[phase(low),phase(high)].sort((a,b)=>a-b);
  const first=layer.loop?Math.ceil(integerEdge(range[0])):0,last=layer.loop?Math.floor(integerEdge(range[1])):0;
  if(!Number.isSafeInteger(first)||!Number.isSafeInteger(last))throw Error('片段循环次数超出可区分精度');
  const count=last-first+1;
  for(let pass=0;pass<count;pass++){
    const n=layer.rate>0?first+pass:last-pass;
    let t=layer.start+(key.time+n*duration-layer.offset)/layer.rate;
    if(compare(t,low)<0||compare(t,high)>0)continue;
    if(mix&&threshold>0){
      const weight=layer.weight*sineFade(t-layer.start,layer.fadeIn)*sineFade(layer.end-t,layer.fadeOut);
      if(compare(weight,threshold)<0)continue;
    }
    const atEntry=compare(t,layer.start)===0,atExit=compare(t,layer.end)===0;
    if(atEntry){if(compare(key.time,layer.offset)!==0)continue;t=layer.start;}
    if(atExit){
      // An endpoint reached on the last pass does not enter another clip repetition.
      if(layer.loop&&((layer.rate>0&&key.time===0)||(layer.rate<0&&key.time===duration)))continue;
      t=layer.end;
    }
    const clipStart=layer.rate>0?key.time===0:key.time===duration;
    if(visit(t,clipStart?1:0)===false)return;
  }
}

export function firstEventTime(model,clipId,id) {
  const a=model.animation,clip=clipId?a.clips?.find(c=>c.id===clipId):a;
  const key=clip?.events?.find(e=>e.id===id);
  if(!key)throw Error('找不到所选事件');
  if(!clipId)return key.time;
  let first=Infinity;
  for(const layer of a.layers??[])if(layer.clip===clipId){
    clipHits(layer,key,clip,layer.start,layer.end,t=>{first=Math.min(first,t);return false;});
  }
  if(!Number.isFinite(first))throw Error('该事件未排入可触发的混合层');
  return first;
}

export function motionEventsBetween(model,from,to,{includeStart=false}={}) {
  if(![from,to].every(v=>Number.isFinite(v)&&v>=0)||typeof includeStart!=='boolean')throw Error('事件查询需要非负有限秒数');
  if(from===to&&!includeStart)return [];
  const a=model.animation,D=a.duration,dir=from>to?-1:1,low=Math.min(from,to),high=Math.max(from,to),out=[];
  if(!a.events?.length&&!a.clips?.some(c=>c.events?.length))return out;
  if(a.loop===false&&compare(low,D)>0)return [];
  const first=a.loop===false?0:Math.max(0,Math.ceil(integerEdge(low/D))-1),last=a.loop===false?0:Math.floor(integerEdge(high/D));
  if(!Number.isSafeInteger(last))throw Error('主时间轴循环次数超出可区分精度');
  function add(cycle,t,key,clip,layer,rank,edge){
    const elapsed=cycle*D+t;
    if(compare(elapsed,low)<0||compare(elapsed,high)>0||(!includeStart&&compare(elapsed,from)===0))return;
    if(out.length>=limit)tooMany();
    out.push({elapsed,at:t,cycle,id:key.id,name:key.name,time:key.time,payload:structuredClone(key.payload??null),
      clip:clip?.id??null,layer:layer?.id??null,direction:dir*Math.sign(layer?.rate??1),rank,edge});
  }
  for(const key of a.events??[]){
    if(last-first>limit+1)tooMany();
    for(let c=first;c<=last;c++)add(c,key.time,key,null,null,0,0);
  }
  for(const [i,layer] of (a.layers??[]).entries()){
    const clip=a.clips.find(c=>c.id===layer.clip);
    for(const key of clip.events??[]){
      if(last-first>limit+1){
        // Avoid enumerating huge intervals even when this key never occurs in the active range.
        let reachable=false;clipHits(layer,key,clip,layer.start,layer.end,()=>{reachable=true;return false;});
        if(reachable)tooMany();continue;
      }
      for(let c=first;c<=last;c++)clipHits(layer,key,clip,low-c*D,high-c*D,(t,edge)=>add(c,t,key,clip,layer,i+1,edge));
    }
  }
  out.sort((x,y)=>compare(x.elapsed,y.elapsed)||x.cycle-y.cycle||x.rank-y.rank||x.edge-y.edge);
  if(dir<0)out.reverse();
  return out.map(({rank,edge,...event})=>event);
}

export function motionEventCursor(model,start,{includeStart=start===0}={}) {
  let previous=start;
  return {advance(elapsed){
    // The first RAF timestamp can precede performance.now() in the task that started playback.
    if(!Number.isFinite(elapsed)||elapsed<0)throw Error('播放时间必须是非负有限秒数');
    elapsed=Math.max(previous,elapsed);
    const events=motionEventsBetween(model,previous,elapsed,{includeStart});
    previous=elapsed;includeStart=false;return events;
  }};
}
