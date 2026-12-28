// One owner per pixel centre. Both triangles of a shared edge evaluate
// its horizontal crossing from the same end and round in the same direction.
const subpixelScale=2**16;
const halfOpenIndex=x=>Math.ceil(Math.round((x-.5)*subpixelScale)/subpixelScale);
const crossing=(a,b,y)=>halfOpenIndex(a[0]+(b[0]-a[0])*((y-a[1])/(b[1]-a[1])));

export function trianglePixelRuns(points,viewport){
  const [a,b,c]=[...points].sort((p,q)=>p[1]-q[1]),runs=[];
  const start=Math.max(viewport.top,Math.ceil(a[1]-.5));
  const end=Math.min(viewport.bottom,Math.ceil(c[1]-.5));
  let previous;
  for(let y=start;y<end;y++){
    const key=y+.5,u=crossing(a,c,key),v=key<b[1]?crossing(a,b,key):crossing(b,c,key);
    const left=Math.max(viewport.left,Math.min(u,v)),right=Math.min(viewport.right,Math.max(u,v));
    if(left>=right)continue;
    if(previous&&previous.left===left&&previous.right===right&&previous.end===y)previous.end++;
    else{previous={left,right,y,end:y+1};runs.push(previous);}
  }
  return runs;
}

// Trace the two staircases. A long vertical edge only needs one command.
export function runPath(runs){
  let path='';
  for(let i=0;i<runs.length;){
    const first=i;
    path+='M'+runs[i].left+' '+runs[i].y;
    while(i+1<runs.length&&runs[i+1].y===runs[i].end){
      const a=runs[i],b=runs[++i];
      if(a.left!==b.left)path+='V'+b.y+'H'+b.left;
    }
    path+='V'+runs[i].end+'H'+runs[i].right;
    for(let j=i;j>first;j--){
      const a=runs[j],b=runs[j-1];
      if(a.right!==b.right)path+='V'+a.y+'H'+b.right;
    }
    path+='V'+runs[first].y+'Z';i++;
  }
  return path;
}
