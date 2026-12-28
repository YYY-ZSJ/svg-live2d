import {frameRate} from './scene-model.mjs';

const bounds=['minX','minY','maxX','maxY'];
function invalid(at,message){
  throw Object.assign(Error(at+' '+message),{at});
}

export function supportReference(b,where,duration){
  if(!b||typeof b!=='object'||Array.isArray(b))return;
  const keys=Object.keys(b);
  if(keys.some(k=>bounds.includes(k))){
    for(const k of keys)if(!bounds.includes(k)||!Number.isFinite(b[k]))invalid(where+'.'+k,'边界需为有限画布坐标');
    if(b.minX>b.maxX||b.minY>b.maxY)invalid(where,'边界下限超过上限');
    return {...b};
  }
  if(!Object.hasOwn(b,'hold'))return;
  if(keys.some(k=>!['hold','fps'].includes(k))||!Array.isArray(b.hold)||!b.hold.length)
    invalid(where,'站定需要非空 hold 区间列表，可指定 fps');
  let scale=1;
  if(b.fps!==undefined){
    if(!['string','number'].includes(typeof b.fps))invalid(where+'.fps','请用数字或分数帧率');
    try{scale=frameRate(b.fps);}catch(e){invalid(where+'.fps',e.message);}
  }
  const check=b.fps===undefined?Number.isFinite:Number.isSafeInteger;
  let end=-1;
  const hold=b.hold.map((range,i)=>{
    const at=where+'.hold['+i+']';
    if(!Array.isArray(range)||range.length!==2||!check(range[0])||!check(range[1]))
      invalid(at,'每段需要起止秒数，指定 fps 后用整数帧号');
    const [from,to]=range.map(x=>x/scale);
    if(from<0||from<=end||from>=to||to>duration)invalid(at,'站定区间必须在主轴内，按时序分开，含两端');
    end=to;
    return [from,to];
  });
  return {hold};
}

// The reference for a hold is always the true start, never the first interior
// sample or the last valid point on the previous step.
export function supportTimes(times,contacts){
  const intervals=contacts.flatMap(c=>c.b.hold??[]);
  if(!intervals.length)return times;
  if(times.some((t,i)=>i&&t<times[i-1]))invalid('times','站定检查需要顺序取样');
  const samples=new Set(times);
  for(const [a,b] of intervals){
    if(a<times[0]||b>times.at(-1))invalid('audit.contacts','检查窗口必须完整覆盖指定的站定区间');
    samples.add(a);samples.add(b);
  }
  return [...samples].sort((a,b)=>a-b);
}

function closest([x,y],{minX=-Infinity,minY=-Infinity,maxX=Infinity,maxY=Infinity}){
  return [Math.min(maxX,Math.max(minX,x)),Math.min(maxY,Math.max(minY,y))];
}

export function measurePair({id,a,b},time,rests,read){
  const range=b.hold?.find(([start,finish])=>start<=time&&time<=finish);
  if(b.hold&&!range)return;
  const p=read(a);
  if(range){
    if(time===range[0])rests.set(id,{range,p});
    const initial=rests.get(id);
    if(initial?.range!==range)throw Error('未能取得站定开始时的参考点');
    return {a:p,b:initial.p,code:'contact-slide',since:range[0]};
  }
  if(b.world||b.target||b.bone)return {a:p,b:read(b),code:'contact-gap'};
  return {a:p,b:closest(p,b),code:'contact-bound'};
}