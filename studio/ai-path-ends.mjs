import {fields} from './ai-cues.mjs';
import {pathDetails} from './ai-path-query.mjs';
import {at,unit} from './geometry.mjs';
import {centerArc} from './path-arc.mjs';
import {pathSegments} from './path-data.mjs';
import {openEndpoints} from './path-subpaths.mjs';

const pageSize=4;

function angle(m,x,y){
  const u=m[0]*x+m[2]*y,v=m[1]*x+m[3]*y;
  if(!Number.isFinite(u)||!Number.isFinite(v)||!u&&!v)return null;
  const deg=(360+Math.atan2(v,u)*180/Math.PI)%360;
  return +deg.toFixed(3)%360;
}

// 从已有笔画向外续画。重合控点或零长段不能决定方向，沿本段轮廓继续寻找。
function outward(segments,first,last,end,m){
  for(let i=first;i<=last;i++){
    const s=segments[end?last-(i-first):i];
    const arc=s.arc&&centerArc(s);
    if(arc){
      const a=arc.start+(end?arc.extent:0),sign=Math.sign(arc.extent)*(end?1:-1);
      const x=-sign*arc.rx*Math.sin(a),y=sign*arc.ry*Math.cos(a);
      return angle(m,arc.c*x-arc.s*y,arc.s*x+arc.c*y);
    }
    const p=end?s.end:s.from;
    for(const q of end?[s.c2,s.q,s.c1,s.from]:[s.c1,s.q,s.c2,s.end]){
      if(!q)continue;
      const deg=angle(m,p[0]-q[0],p[1]-q[1]);
      if(deg!==null)return deg;
    }
  }
  return null;
}

function summarize(d,m,cursor){
  const segments=pathSegments(d),pairs=openEndpoints(segments);
  const ends=[];
  for(let k=cursor;k<Math.min(cursor+pageSize,pairs.length/2);k++){
    const {part,segment:a}=pairs[2*k],b=pairs[2*k+1].segment;
    const tip=(i,end)=>{
      const point=at(m,segments[i].end);
      if(!point.every(Number.isFinite))throw Error('端点超出可表示范围');
      return [i,...point.map(n=>+n.toFixed(4)),outward(segments,a+1,b,end,m)];
    };
    ends.push([part,tip(a,false),tip(b,true)]);
  }
  return {ends,...cursor+pageSize<pairs.length/2&&{nextEnd:cursor+pageSize}};
}

export function describeEnds(model,items,option){
  const spec=option===true?{}:option==='local'?{space:option}:fields(option,['space','cursor'],'ends');
  const {space='svg',cursor=0}=spec;
  if(!['svg','local'].includes(space)||!Number.isSafeInteger(cursor)||cursor<0)
    throw Error('ends.space 为 svg 或 local，ends.cursor 从 0 开始');
  return pathDetails(model,items,{svg:space==='svg',error:'endError',read:(d,m)=>summarize(d,m??unit,cursor)});
}
