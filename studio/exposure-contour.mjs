import {pathSegments,serializeSegments} from './path-data.mjs';
import {at,invert} from './geometry.mjs';
import {cutBezier} from './path-topology.mjs';
import {combinedCubic} from './exposure-cubic-span.mjs';

const sub=(a,b)=>a.map((x,i)=>x-b[i]);
const add=(a,b,t)=>a.map((x,i)=>x+t*b[i]);
const dot=(a,b)=>a[0]*b[0]+a[1]*b[1];
const cross=(a,b)=>a[0]*b[1]-a[1]*b[0];
const dist=(a,b)=>Math.hypot(...sub(a,b));
const bendLimit=Math.cos(Math.PI/6);
const maxExtrapolation=1.5;

function closedRings(d){
  const rings=[];let edges=null;
  for(const s of pathSegments(d)){
    if(s.type==='M'){if(edges)return null;edges=[];continue;}
    if(!edges)return null;
    if(s.type==='Z'){if(dist(s.from,s.end)>1e-9)edges.push({type:'L',command:'L',from:s.from,end:s.end});rings.push(edges);edges=null;continue;}
    const type=({S:'C',T:'Q',V:'L',H:'L'})[s.type]??s.type;edges.push({...s,command:type,type});
  }
  return edges||rings.some(r=>!r.length)?null:rings;
}
function pathOf(rings){
  return rings.map(edges=>{
    const point=edges[0].from;
    return serializeSegments([{command:'M',type:'M',from:[0,0],end:point},...edges,{command:'Z',type:'Z',from:edges.at(-1).end,end:point}]);
  }).join(' ');
}
function dropRing(d,rings,index){
  const starts=[...d.matchAll(/[mM]/g)].map(match=>match.index);
  const chunks=starts.map((start,i)=>d.slice(start,starts[i+1]));
  // A relative moveto after the deleted closed ring was relative to that ring's first point.
  if(chunks[index+1]?.startsWith('m'))chunks[index+1]=pathOf([rings[index+1]]);
  chunks.splice(index,1);return chunks.join('');
}
function hull(s){return [s.from,s.c1,s.c2,s.q,s.end].filter(Boolean);}
function polygonContainsAll(roi){
  const edges=roi.map((a,i)=>[a,sub(roi[(i+1)%roi.length],a)]);
  const sides=p=>edges.map(([a,d])=>cross(d,sub(p,a)));
  const turns=roi.flatMap(sides),sign=turns.every(x=>x>=-1e-8)?1:turns.every(x=>x<=1e-8)?-1:0;
  return p=>sign!==0&&sides(p).every(v=>sign*v>=-1e-8);
}
export function controlPoints(s){
  if(s.c1)return [s.from,s.c1,s.c2,s.end];
  if(s.q)return [s.from,add(s.from,sub(s.q,s.from),2/3),add(s.end,sub(s.q,s.end),2/3),s.end];
  if(['L','H','V'].includes(s.type)){const d=sub(s.end,s.from);return [s.from,add(s.from,d,1/3),add(s.from,d,2/3),s.end];}
  return null;
}
function outwardPolynomial(ctrl){
  const [p0,p1,p2,p3]=ctrl,v=sub(p3,p2).map(x=>3*x),a=p3.map((x,i)=>3*(x-2*p2[i]+p1[i]));
  const j=p3.map((x,i)=>x-3*p2[i]+3*p1[i]-p0[i]);
  return {v,at:t=>p3.map((x,i)=>x+t*(v[i]+t*(a[i]+t*j[i]))),tangent:t=>v.map((x,i)=>x+t*(2*a[i]+3*t*j[i]))};
}
function reach(poly,to){
  const length=Math.hypot(...poly.v);if(length<1e-8)return null;
  let t=Math.min(maxExtrapolation,dist(poly.at(0),to)/length);
  for(let i=0;i<12;i++){
    const v=poly.tangent(t),n=dot(v,v);if(n<1e-12)return null;
    const next=Math.min(maxExtrapolation,Math.max(0,t-dot(sub(poly.at(t),to),v)/n));
    if(Math.abs(t-next)<1e-10){t=next;break;}t=next;
  }
  return t>1e-8?t:null;
}
const tangentCos=(v,w)=>dot(v,w)/(Math.hypot(...v)*Math.hypot(...w));
export function continuePolynomial(left,right,tolerance){
  const a=controlPoints(left),b=controlPoints(right);if(!a||!b)return null;
  const p=outwardPolynomial(a),q=outwardPolynomial(b.toReversed());
  const s=reach(p,right.from),t=reach(q,left.end);if(s===null||t===null)return null;
  const errors=[0,.25,.5,.75,1].map(u=>dist(p.at(s*u),q.at(t*(1-u))));
  if(Math.max(...errors)>tolerance)return null;
  const d={type:'C',command:'C',from:left.end,end:right.from,c1:add(left.end,p.v,s/3),c2:add(right.from,q.v,t/3)};
  return {d,error:Math.max(...errors),extensions:[s,t]};
}
function intersectHem(left,right,toBack){
  if(left.type!=='L'||right.type!=='L')return null;
  const p=at(toBack,left.end),q=at(toBack,right.from),u=sub(p,at(toBack,left.from)),v=sub(q,at(toBack,right.end));
  const denom=cross(u,v),sine=Math.abs(denom)/(Math.hypot(...u)*Math.hypot(...v));
  // Nearly parallel rays cannot localize a corner stably from the visible directions.
  if(!(sine>=Math.sin(Math.PI/36)))return null;
  const offset=sub(q,p),t=cross(offset,v)/denom,s=cross(offset,u)/denom;
  if(!(Math.min(t,s)>0&&Math.max(t,s)<=maxExtrapolation))return null;
  const vertex=add(left.end,sub(left.end,left.from),t),line=(from,end)=>({from,end,command:'L',type:'L'});
  return {pieces:[line(left.end,vertex),line(vertex,right.from)],extensions:[t,s],vertex,
    crossingAngleDegrees:Math.asin(Math.min(1,sine))*180/Math.PI};
}
function notch(ring,start,count,tol,corner,toBack){
  const n=ring.length,edge=i=>ring[(i+n)%n],before=edge(start-1),after=edge(start+count);
  const beforePts=controlPoints(before),afterPts=controlPoints(after),first=controlPoints(edge(start)),last=controlPoints(edge(start+count-1));
  if(!beforePts||!afterPts||!first||!last)return null;
  const inDir=p=>sub(p[3],p[2]),outDir=p=>sub(p[1],p[0]);
  if(!(tangentCos(inDir(beforePts),outDir(first))<bendLimit&&tangentCos(inDir(last),outDir(afterPts))<bendLimit))return null;
  const recovery=corner?intersectHem(before,after,toBack):continuePolynomial(before,after,tol);if(!recovery)return null;
  return {...recovery,remaining:Array.from({length:n-count},(_,j)=>edge(start+count+j))};
}
function chordDistance(p,a,b){
  const u=sub(b,a),n=dot(u,u);
  return n?dist(p,add(a,u,Math.max(0,Math.min(1,dot(sub(p,a),u)/n)))):dist(p,a);
}
function refinedGap(curve,toBack,pitch){
  const pending=[controlPoints(curve)],pieces=[];let worst=0;
  while(pending.length){
    const controls=pending.pop(),[a,b,c,d]=controls.map(p=>at(toBack,p));
    const error=Math.max(chordDistance(b,a,d),chordDistance(c,a,d));
    if(error>pitch){
      if(pending.length+pieces.length+2>64)return null;
      const [left,right]=cutBezier(controls,.5);pending.push(right,left);continue;
    }
    worst=Math.max(worst,error);
    const [from,c1,c2,end]=controls;pieces.push({type:'C',command:'C',from,c1,c2,end});
  }
  return {pieces,worst};
}
export function contourCandidates(d,roi,backToMaterial,pitch,mode='adaptive'){
  const rings=closedRings(d);if(!rings)return [];
  const corner=mode==='corner',refine=mode!=='unsplit';
  const toBack=invert(backToMaterial);
  const inside=polygonContainsAll(roi.map(p=>at(backToMaterial,p)));
  const tol=pitch*.2*Math.max(Math.hypot(...backToMaterial.slice(0,2)),Math.hypot(...backToMaterial.slice(2,4)));
  const candidates=[];
  const sourceSpan=mode==='source-span';
  for(const [ri,ring] of rings.entries()){
    const within=ring.map(s=>s.type!=='A'&&hull(s).every(inside));
    if(within.every(Boolean)){
      if(!corner&&!sourceSpan&&rings.length>1)candidates.push({method:'enclosed-void',d:dropRing(d,rings,ri),ring:ri});
      continue;
    }
    for(let i=0;i<ring.length;i++){
      if(!within[i]||within[(i+ring.length-1)%ring.length])continue;
      let n=1;while(within[(i+n)%ring.length])n++;
      const result=notch(ring,i,n,tol,corner,toBack);if(!result)continue;
      if(sourceSpan){
        const rest=result.remaining,joined=combinedCubic(rest.at(-1),result.d,rest[0],toBack,pitch);
        if(!joined||rest.length<2||!hull(result.d).every(inside))continue;
        const {curve,...proof}=joined,replacement=[curve,...rest.slice(1,-1)];
        candidates.push({method:'two-sided-polynomial',representation:'source-span',agreement:result.error,...proof,
          d:pathOf(rings.map((r,j)=>j===ri?replacement:r)),ring:ri,start:i,removed:n,extensions:result.extensions,newSpans:1});
        continue;
      }
      const gap=corner?{pieces:result.pieces,worst:0}:refine?refinedGap(result.d,toBack,pitch):{pieces:[result.d],worst:null};
      if(!gap||!gap.pieces.every(piece=>hull(piece).every(inside)))continue;
      const replacement=[...gap.pieces,...result.remaining];
      const method=corner?{method:'confirmed-line-corner',vertex:result.vertex,crossingAngleDegrees:result.crossingAngleDegrees}:
        {method:'two-sided-polynomial',agreement:result.error,representation:refine?'pitch-bounded':'gap-only'};
      candidates.push({...method,d:pathOf(rings.map((r,j)=>j===ri?replacement:r)),ring:ri,start:i,removed:n,
        materialTolerance:tol,extensions:result.extensions,newSpans:gap.pieces.length,maxChordDeviationInBack:gap.worst});
    }
  }
  return candidates;
}

export function contourModeFor(rule,refine){
  if(rule.contourMode==='corner'||rule.contourMode==='source-span')return rule.contourMode;
  return refine?'adaptive':'unsplit';
}
export function witnessedAdditions(grid,restFront,missing,testOriginal,testCandidate,backToMaterial,otherVisibility=null,strokeChanged=null,onRejected){
  let added=0,witnessed=0,alwaysOtherForeground=0,strokeCells=0,firstUnseen,firstUnexplained;
  const backPoint=i=>[grid.x+(i%grid.w+.5)*grid.step,grid.y+(Math.floor(i/grid.w)+.5)*grid.step];
  function reject(code,field,i,counts){
    if(onRejected){
      const back=i==null?null:backPoint(i);
      const sample=back?{cell:[i%grid.w,Math.floor(i/grid.w)],back,material:at(backToMaterial,back),
        inside:!!grid.inside[i],restFrontAlpha:restFront[i],inSupportMask:!!missing[i]}:null;
      onRejected({code,field,sample,...(counts?{counts}:{})});
    }
    return null;
  }
  for(let i=0;i<missing.length;i++){
    const p=at(backToMaterial,backPoint(i));
    if(strokeChanged?.(...p)){
      // Bound the changed stroke on both sides, including the outside of the fill.
      const x=i%grid.w,y=Math.floor(i/grid.w);
      if(!grid.inside[i])return reject('outside-region','stroke',i);
      if(restFront[i]<254)return reject('insufficient-cover','stroke',i);
      if(x===0||x===grid.w-1||y===0||y===grid.h-1)return reject('grid-edge','stroke',i);
      strokeCells++;
    }
    const before=testOriginal(...p),after=testCandidate(...p);if(before===after)continue;
    if(before)return reject('removes-source','fill',i);
    if(!grid.inside[i])return reject('outside-region','fill',i);
    if(restFront[i]<254)return reject('insufficient-cover','fill',i);
    added++;
    if(missing[i]){witnessed++;continue;}
    firstUnseen??=i;
    if(otherVisibility?.[i]===1)alwaysOtherForeground++;
    else firstUnexplained??=i;
  }
  // A cell covered by another opaque surface every time the front moves is unobservable.
  // Still require an observed majority of the actual proposed geometry.
  if(!added)return reject('no-new-fill','fill');
  if(witnessed<added/2||witnessed<.8*(added-alwaysOtherForeground))
    return reject('insufficient-motion','fill',firstUnexplained??firstUnseen,{added,witnessed,alwaysOtherForeground});
  return {added,witnessed,...(otherVisibility?{alwaysOtherForeground}:{}),...(strokeChanged?{changedStrokeCells:strokeCells}:{})};
}
