import {pathSegments,serializeSegments} from './path-data.mjs';
import {centerArc,pointOnArc} from './path-arc.mjs';
import {breakEndpoint,joinEndpoints} from './path-subpaths.mjs';

const lerp=(a,b,t)=>a.map((v,k)=>v+(b[k]-v)*t);
const controls=s=>s.c1?[s.from,s.c1,s.c2,s.end]:s.q?[s.from,s.q,s.end]:[s.from,s.end];
export function cutBezier(points,t){
  let row=points;const left=[row[0]],right=[row.at(-1)];
  while(row.length>1){
    row=row.slice(1).map((p,k)=>lerp(row[k],p,t));left.push(row[0]);right.unshift(row.at(-1));
  }
  return [left,right];
}

export function segmentPoint(s,t){
  if(s.type==='M'||t===1)return s.end;
  if(t===0)return s.from;
  if(s.type==='A'){const arc=centerArc(s);if(arc)return pointOnArc(arc,t);}
  return cutBezier(controls(s),t)[0].at(-1);
}
function command(s,type,fields){
  return {type,command:s.command===s.type?type:type.toLowerCase(),...fields};
}
function split(s,t){
  if(!Number.isFinite(t)||t<=0||t>=1)throw Error('分割位置应严格介于 0 和 1 之间');
  if(s.type==='M')throw Error('起点没有入边，请选择要分割的曲线段');
  if(s.type==='A'){
    const arc=centerArc(s);
    if(arc){
      const mid=pointOnArc(arc,t),make=(from,end,ratio)=>command(s,'A',{from,end,arc:[arc.rx,arc.ry,s.arc[2],Number(Math.abs(arc.extent*ratio)>Math.PI),s.arc[4]]});
      return [make(s.from,mid,t),make(mid,s.end,1-t)];
    }
    if(s.from.every((v,i)=>v===s.end[i]))throw Error('弧的端点重合，没有可分割的弧长');
  }
  const type=s.c1?'C':s.q?'Q':['H','V'].includes(s.type)?s.type:'L';
  return cutBezier(controls(s),t).map((p,i)=>{
    const fields={from:p[0],end:p.at(-1)};
    if(type==='C'){fields.c1=p[1];fields.c2=p[2];}
    if(type==='Q')fields.q=p[1];
    return command(s,s.type==='Z'&&i===1?'Z':type,fields);
  });
}

function interval(segments,i){
  let start=i;
  while(start>0&&segments[start].type!=='M'&&segments[start-1].type!=='Z')start--;
  let end=start+1;
  while(end<segments.length&&segments[end].type!=='M'&&segments[end-1].type!=='Z')end++;
  return [start,end];
}
export function editTopology(d,cmd){
  const segments=pathSegments(d),i=cmd.segment;
  if(!Number.isInteger(i)||i<0||i>=segments.length)throw Error('请选择当前路径的有效段号');
  if(cmd.op==='path.break')return breakEndpoint(segments,i);
  if(cmd.op==='path.join')return joinEndpoints(segments,i,cmd.otherSegment);
  const s=segments[i];
  if(cmd.op==='path.split'){
    segments.splice(i,1,...split(s,cmd.t??.5));return serializeSegments(segments,true);
  }
  const [a,b]=interval(segments,i),part=segments.slice(a,b),oldStart=part[0].type==='M'?part[0].end:part[0].from;
  const closed=part.at(-1).type==='Z';
  if(cmd.op==='path.deleteNode'){
    if(s.type==='Z')throw Error('闭合边终点与起点共用，请在起点上删除节点');
    if(part.filter(v=>v.type!=='Z'&&v.type!=='M').length<=1)throw Error('每个子路径至少保留一段曲线，如需移除对象请用删除对象');
    if(s.type==='M'){
      const next=part[1];part.splice(0,2,command(s,'M',{from:s.from,end:next.end}));
    }else part.splice(i-a,1);
  }else if(cmd.op==='path.close'){
    if(closed)throw Error('该子路径已经闭合');
    if(!part.some(v=>v.type!=='M'))throw Error('请先添加一段曲线');
    part.push(command(s,'Z',{from:part.at(-1).end,end:oldStart}));
  }else if(cmd.op==='path.open'){
    if(!closed)throw Error('该子路径已经打开');
    part.pop();
  }else throw Error('未知路径拓扑编辑');
  // A draw immediately after Z implicitly starts another subpath at the old start.
  if(closed&&segments[b]&&segments[b].type!=='M')part.push(command(s,'M',{end:oldStart}));
  segments.splice(a,b-a,...part);
  return serializeSegments(segments,true);
}
