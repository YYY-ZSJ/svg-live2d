import {pathSegments,serializeSegments} from './path-data.mjs';

const move=p=>({type:'M',command:'M',end:p});
const line=(a,b)=>({type:'L',command:'L',from:a,end:b});
const equal=(a,b)=>a[0]===b[0]&&a[1]===b[1];

// Only the first relative moveto after a cut can inherit a different current point.
// Keep its lowercase command so implicit lineto pairs retain their original meaning.
function contourMoves(d){return pathSegments(d,{sourceCommands:true}).filter(s=>s.type==='M');}
function carry(d,move,pen,stop){
  if(move.command==='M'||equal(move.from,pen))return d.slice(move.sourceStart,stop);
  const tail=d.slice(move.sourceEnd,stop);
  // A rewritten integer can absorb the decimal point of the next implicit line.
  return 'm'+move.end.map((n,i)=>n-pen[i]).join(' ')+(tail.startsWith('.')?' ':'')+tail;
}
export function standaloneSourceContours(d){
  const moves=contourMoves(d);
  return moves.map((m,i)=>carry(d,m,[0,0],moves[i+1]?.sourceStart??d.length));
}
export function separateSourceContour(d,index){
  const moves=contourMoves(d);
  if(!Number.isInteger(index)||index<0||index>=moves.length)throw Error('子路径序号应在 0 到 '+(moves.length-1)+' 之间');
  const m=moves[index],next=moves[index+1],end=next?.sourceStart??d.length;
  const selected=carry(d,m,[0,0],end);
  const remaining=moves.length===1?'':d.slice(0,m.sourceStart)+(next?carry(d,next,m.from,d.length):'');
  return {selected,remaining,count:moves.length};
}

export function subpaths(segments){
  const parts=[];
  for(let i=0;i<segments.length;){
    const first=segments[i],explicit=first.type==='M',edgesStart=explicit?i+1:i;
    let end=edgesStart;
    while(end<segments.length&&segments[end].type!=='M'){
      const closed=segments[end++].type==='Z';if(closed)break;
    }
    const edges=segments.slice(edgesStart,end),start=explicit?first:move(first.from);
    parts.push({start,edges,first:i,end,edgesStart,closed:edges.at(-1)?.type==='Z'});
    i=end;
  }
  return parts;
}
function endpoints(parts){
  return parts.flatMap((p,k)=>p.closed||!p.edges.length?[]:[
    {segment:p.edgesStart-1,part:k,side:'start'},
    {segment:p.end-1,part:k,side:'end'}
  ]);
}
// A drawing command immediately following Z starts at the preceding Z endpoint.
export function openEndpoints(segments){return endpoints(subpaths(segments));}

function reverseEdge(s){
  const fields={from:s.end,end:s.from};
  let type=s.type;
  if(s.c1){type='C';fields.c1=s.c2;fields.c2=s.c1;}
  else if(s.q){type='Q';fields.q=s.q;}
  else if(type==='A'){fields.arc=[...s.arc];fields.arc[4]=1-fields.arc[4];}
  return {...fields,type,command:s.command===s.type?type:type.toLowerCase()};
}
function oriented(part,reverse){return reverse?part.edges.slice().reverse().map(reverseEdge):part.edges;}
function assemble(parts,changes){
  return serializeSegments(parts.flatMap((part,i)=>changes.get(i)??[part.start,...part.edges]),true);
}

export function joinEndpoints(segments,i,j){
  const parts=subpaths(segments),ends=endpoints(parts),a=ends.find(e=>e.segment===i),b=ends.find(e=>e.segment===j);
  if(!a||!b||i===j)throw Error('接合需要两处不同的开放子路径端点');
  if(a.part===b.part){
    const p=parts[a.part];
    return assemble(parts,new Map([[a.part,[p.start,...p.edges,{type:'Z',command:'Z',end:p.start.end}]]]));
  }
  const left=oriented(parts[a.part],a.side==='start'),right=oriented(parts[b.part],b.side==='end');
  const x=left.at(-1).end,y=right[0].from,bridge=equal(x,y)?[]:[line(x,y)];
  const joined=[move(left[0].from),...left,...bridge,...right];
  return assemble(parts,new Map([[Math.min(a.part,b.part),joined],[Math.max(a.part,b.part),[]]]));
}

export function breakEndpoint(segments,i){
  const parts=subpaths(segments),k=parts.findIndex(p=>i>=p.first&&i<p.end);
  const p=parts[k],selected=segments[i];
  if(!p)throw Error('请选择当前路径的有效段号');
  const cut=Math.max(0,i-p.edgesStart+1),start=move(selected.end);
  if(p.closed){
    const closing=p.edges.at(-1),edges=p.edges.slice(0,-1);
    if(!equal(closing.from,closing.end))edges.push(line(closing.from,closing.end));
    if(!edges.length)throw Error('没有可断开的闭合轮廓');
    const offset=selected.type==='Z'?0:cut%edges.length;
    return assemble(parts,new Map([[k,[start,...edges.slice(offset),...edges.slice(0,offset)]]]));
  }
  if(cut===0||cut>=p.edges.length)throw Error('该处已是开放端点，请在子路径的内部节点断开');
  return assemble(parts,new Map([[k,[p.start,...p.edges.slice(0,cut),start,...p.edges.slice(cut)]]]));
}
