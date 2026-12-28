import {cubicSamples} from './interop-spine-tracks.mjs';

// Check the complete key grid before checking its values. The next
// segment owns the outgoing easing of the shared endpoint.
function unchanged(keys,i,span,recover){
  if(!Array.isArray(span)||span.length!==8||!span.every(Number.isFinite))return;
  const [t0,v0,x1,y1,x2,y2,t1,v1]=span,curve=[x1,y1,x2,y2];
  if(keys[i].time!==t0||keys[i].curve!==undefined)return;
  let samples;
  try{samples=cubicSamples({time:t0,value:v0,curve},{time:t1,value:v1},'value',0,1);}
  catch{return;}
  const end=i+samples.length+1;
  if(keys[end]?.time!==t1)return;
  for(const [j,[time]] of samples.entries()){
    const key=keys[i+j+1];
    if(key.time!==time||key.curve!==undefined)return;
  }
  const pair=recover(keys.slice(i,end+1),samples,span);
  if(pair)return {end,curve,pair};
}

export function restoreCurves(keys,spans,recover){
  const index=new Map(keys.map((k,i)=>[k.time,i])),result=[];
  let cursor=0,count=0,firstEdit;
  for(const span of spans){
    const i=index.get(span?.[0]);
    const match=i!==undefined&&i>=cursor-1&&unchanged(keys,i,span,recover);
    if(!match){firstEdit??=span?.[0];continue;}
    while(cursor<i)result.push(keys[cursor++]);
    if(i===cursor-1)result.at(-1).curve=match.curve;
    else result.push({...match.pair[0],curve:match.curve});
    result.push({...match.pair[1]});
    cursor=match.end+1;
    count++;
  }
  if(!count)return {keys,count,firstEdit};
  while(cursor<keys.length)result.push(keys[cursor++]);
  return {keys:result,count,firstEdit};
}

// Restore matching endpoints too. Repeated setup scaling otherwise drifts
// by a last bit each round trip.
function boneValues(keys,samples,span,setup=1){
  const same=(key,v)=>key.value===v*setup*(1/setup);
  if(!same(keys[0],span[1])||!same(keys.at(-1),span[7]))return;
  for(const [i,[,v]] of samples.entries())if(!same(keys[i+1],v))return;
  return [{...keys[0],value:span[1]},{...keys.at(-1),value:span[7]}];
}

export function restoreBoneCurves(output,records,report,label,baked){
  if(!Array.isArray(records))return;
  for(const row of records){
    if(!Array.isArray(row?.spans)||baked?.has(row.bone))continue;
    const channels=output[row.bone],keys=channels?.[row.axis];
    if(!Array.isArray(keys))continue;
    const result=restoreCurves(keys,row.spans,(frames,samples,span)=>boneValues(frames,samples,span,row.setup));
    const [first,next]=result.keys;
    // Studio's neutral preroll must not take control from lower Spine tracks.
    if(row.late>0&&next?.time===row.late&&first.time===0&&first.value===0&&first.curve==='stepped'){
      channels[row.axis]=result.keys.slice(1);
      report.lateStarts=(report.lateStarts??0)+1;
    }else channels[row.axis]=result.keys;
    if(result.count)report.boneCurves=(report.boneCurves??0)+result.count;
    const fallback=row.spans.length-result.count;
    if(fallback){
      report.curveEdits=(report.curveEdits??0)+fallback;
      report.firstCurveEdit??=label+' / '+row.bone+' / '+row.axis;
    }
  }
}
