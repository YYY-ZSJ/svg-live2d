import {at,invert} from './geometry.mjs';
import {pathSegments,serializeSegments} from './path-data.mjs';
import {controlPoints} from './exposure-contour.mjs';

const distance=(p,q)=>Math.hypot(p[0]-q[0],p[1]-q[1]);
const reverse=edges=>edges.toReversed().map(pts=>pts.toReversed());
const put=(p,offset)=>p.map((v,i)=>v+offset[i]);
function controlError(actual,expected,map){
  const p=controlPoints(actual);
  return p?Math.max(...p.map((x,i)=>distance(at(map,x),expected[i]))):Infinity;
}

// The opaque foreground only hid an interval. Keep the independently authored open subpath, its cap
// and the rest of its drawing byte-for-byte, and add just that interval as a new native subpath.
export function sharedOutline(original,recovered,evidence,outlineToMaterial){
  if(evidence.method!=='two-sided-polynomial'||!Number.isInteger(evidence.newSpans)||evidence.newSpans<1)return null;
  const edge=pathSegments(original),fill=pathSegments(recovered);
  if(edge.filter(s=>s.type==='M').length!==1||edge.some(s=>s.type==='Z')||edge.length<3||
     fill.filter(s=>s.type==='M').length!==1||fill.at(-1)?.type!=='Z')return null;
  const count=evidence.newSpans;if(count+1>=fill.length-1)return null;
  const middle=fill.slice(1,1+count).map(controlPoints);
  const before=controlPoints(fill.at(-2)),after=controlPoints(fill[1+count]);if(!before||!after||middle.some(s=>!s))return null;
  for(const flipped of [false,true]){
    const [incoming,outgoing]=flipped?[after.toReversed(),before.toReversed()]:[before,after];
    const error=Math.max(controlError(edge.at(-1),incoming,outlineToMaterial),controlError(edge[1],outgoing,outlineToMaterial));
    if(error>evidence.materialTolerance)continue;
    const map=invert(outlineToMaterial),pieces=(flipped?reverse(middle):middle).map(p=>p.map(v=>at(map,v)));
    const first=pieces[0],last=pieces.at(-1),start=edge.at(-1).end,end=edge[0].end;
    first[1]=put(first[1],start.map((v,i)=>v-first[0][i]));first[0]=start;
    last[2]=put(last[2],end.map((v,i)=>v-last[3][i]));last[3]=end;
    const segments=pieces.map(([from,c1,c2,end])=>({from,c1,c2,end,type:'C',command:'C'}));
    const d=original+' '+serializeSegments([{type:'M',command:'M',from:edge.at(-1).end,end:start},...segments]);
    return {d,reversed:flipped,neighborControlMaxError:error,newSpans:count};
  }
  return null;
}
