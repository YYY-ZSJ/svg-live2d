// One owner per device-pixel centre. Independently rasterized sloping SVG masks can
// disagree on a pixel exactly at a shared edge, even when their float endpoints match.
const subpixelScale=2**16;
const halfOpenIndex=x=>Math.ceil(Math.round((x-.5)*subpixelScale)/subpixelScale);

export function trianglePixelRuns(points,viewport){
  const runs=[],ys=points.map(p=>p[1]),start=Math.max(viewport.top,halfOpenIndex(Math.min(...ys)));
  const end=Math.min(viewport.bottom,halfOpenIndex(Math.max(...ys)));
  const edges=points.map((a,i)=>[a,points[(i+1)%3]]).map(([a,b])=>a[1]<=b[1]?[a,b]:[b,a]);
  let previous;
  for(let y=start;y<end;y++){
    const yc=y+.5,intersections=[];
    for(const [a,b] of edges)if(a[1]<=yc&&yc<b[1])
      intersections.push(a[0]+(b[0]-a[0])*((yc-a[1])/(b[1]-a[1])));
    if(intersections.length!==2)continue;
    const left=Math.max(viewport.left,halfOpenIndex(Math.min(...intersections)));
    const right=Math.min(viewport.right,halfOpenIndex(Math.max(...intersections)));
    if(left>=right)continue;
    if(previous&&previous.left===left&&previous.right===right&&previous.end===y)previous.end++;
    else{previous={left,right,y,end:y+1};runs.push(previous);}
  }
  return runs;
}

export function runPath(runs) {
  return runs.map(({left,right,y,end})=>'M'+left+' '+y+'H'+right+'V'+end+'H'+left+'Z').join('');
}
