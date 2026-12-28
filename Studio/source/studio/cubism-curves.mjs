import {curveValid,handles} from './value-curve.mjs';

const lerp=([x,y],[u,v],t)=>[x+t*(u-x),y+t*(v-y)];

function split(start,a,b,end,t){
  const p=lerp(start,a,t),q=lerp(a,b,t),r=lerp(b,end,t);
  const s=lerp(p,q,t),h=lerp(q,r,t);
  return [p,s,lerp(s,h,t),h,r];
}

function controls([x,y,ease],[t,v]){
  const [a,b,c,d]=handles(ease);
  return [[x+a*(t-x),y+(v-y)*b],[x+c*(t-x),y+(v-y)*d]];
}

function cubic(keys,a,b,end){
  const start=keys.at(-1),[x,y]=start,[u,v]=end;
  if(!curveValid([(a[0]-x)/(u-x),0,(b[0]-x)/(u-x),1]))throw Error('贝塞尔时间柄越界');
  if(y===v&&(a[1]!==y||b[1]!==y)){
    // Split at an interior point with nonzero excursion before normalizing each value span.
    for(const t of [.5,.25,.75]){
      const [p,s,mid,h,r]=split(start,a,b,end,t);
      if(mid[1]===y)continue;
      cubic(keys,p,s,mid);cubic(keys,h,r,end);return;
    }
  }
  const slope=z=>y===v?0:(z-y)/(v-y);
  start.push([(a[0]-x)/(u-x),slope(a[1]),(b[0]-x)/(u-x),slope(b[1])]);
  keys.push(end);
}

function moveKnot(keys,i,value){
  const out=keys.slice();
  out[i]=[...keys[i]];
  out[i][1]=value;
  // Equal endpoints would otherwise flatten a curved excursion. Move the
  // adjacent handle with the key, and split the resulting curve if required.
  for(const j of [i,i-1]){
    const left=keys[j],right=keys[j+1];
    if(!left||!right||out[j][1]!==out[j+1][1]||!handles(left[2])||left[2]==='linear')continue;
    const [a,b]=controls(left,right),part=[out[j].slice(0,2)];
    a[1]+=out[j][1]-left[1];
    b[1]+=out[j+1][1]-right[1];
    cubic(part,a,b,out[j+1]);
    out.splice(j,2,...part);
  }
  return out;
}

function insertCurve(out,i,[p,s,mid,h,r],time=mid[0],value=mid[1]){
  const delta=value-mid[1],pair=[out[i-1].slice(0,2)];
  s[1]+=delta;h[1]+=delta;
  cubic(pair,p,s,[time,value]);
  cubic(pair,h,r,out[i]);
  out.splice(i-1,2,...pair);
  return out;
}

// A changed standard exp3 sample belongs at its authored clip time. A split
// cubic keeps the outer tangents and translates both handles at the new knot.
export function retouchExpression(keys,time,value){
  const i=keys.findIndex(([t])=>t>=time);
  if(i>=0&&keys[i][0]===time)return moveKnot(keys,i,value);
  const out=keys.slice();
  if(i<0){out.push([time,value]);return out;}
  const from=keys[i-1],end=keys[i],ease=from?.[2];
  if(!from||ease==='linear'||ease==='step'||ease==='inverseStep'){
    out.splice(i,0,[time,value,ease??'linear']);
    return out;
  }
  const [a,b]=controls(from,end);
  // Halving a crossed pair gives two ordered time-control pairs. An
  // arbitrary first cut could put the new handles outside their intervals.
  if(a[0]>b[0]){
    const half=split(from,a,b,end,.5);
    if(half[2][0]===time)return insertCurve(out,i,half,time,value);
    return retouchExpression(insertCurve(out,i,half),time,value);
  }
  let lo=0,hi=1,parts;
  // Solve the absolute time on the non-uniform Bézier, to double precision.
  for(let n=0;n<53;n++){
    const t=(lo+hi)/2;
    parts=split(from,a,b,end,t);
    const x=parts[2][0];
    if(x===time)break;
    if(x<time)lo=t;else hi=t;
  }
  return insertCurve(out,i,parts,time,value);
}

export function readCurve(list,restricted=false){
  if(!Array.isArray(list)||list.length<2||!list.every(Number.isFinite))throw Error('曲线数据无效');
  const keys=[list.slice(0,2)];
  let at=2;
  while(at<list.length){
    const type=list[at++],end=at+(type===1?6:2);
    if(![0,1,2,3].includes(type)||end>list.length)throw Error('片段缺失或类型未知');
    const prior=keys.at(-1),point=list.slice(end-2,end),dt=point[0]-prior[0];
    if(dt<=0)throw Error('关键时刻未递增');
    if(type===1){
      const a=list.slice(at,at+2),b=list.slice(at+2,at+4);
      if(restricted){a[0]=prior[0]+dt/3;b[0]=point[0]-dt/3;}
      cubic(keys,a,b,point);
    }else{
      prior.push(['linear',null,'step','inverseStep'][type]);
      keys.push(point);
    }
    at=end;
  }
  return keys;
}
export function writeCurve(keys,convert=v=>v){
  const segments=[keys[0][0],convert(keys[0][1])];
  let points=1;
  for(let i=1;i<keys.length;i++){
    const [,,ease='smooth']=keys[i-1],[t,v]=keys[i];
    const kind={linear:0,step:2,inverseStep:3}[ease]??1;
    segments.push(kind);
    if(kind===1){
      const [[x1,y1],[x2,y2]]=controls(keys[i-1],keys[i]);
      segments.push(x1,convert(y1),x2,convert(y2));
      points+=2;
    }
    segments.push(t,convert(v));points++;
  }
  return {segments,points};
}
