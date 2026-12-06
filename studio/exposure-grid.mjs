export function exposureBounds(rule) {
  const p=rule.roi,res=rule.resolution??192;
  if (!Array.isArray(p)||p.length<3||p.some(v=>!Array.isArray(v)||v.length!==2||!v.every(Number.isFinite)))throw Error('接触区域需要后件局部坐标中的多边形');
  if(!Number.isInteger(res)||res<16||res>1024)throw Error('采样长边应为 16–1024 像素');
  const xs=p.map(v=>v[0]),ys=p.map(v=>v[1]),x=Math.min(...xs),y=Math.min(...ys),width=Math.max(...xs)-x,height=Math.max(...ys)-y;
  if(width<=0||height<=0)throw Error('接触区域没有面积');
  const step=Math.max(width,height)/res;
  return {x,y,step,w:Math.ceil(width/step),h:Math.ceil(height/step)};
}
export function exposureGrid(rule) {
  const p=rule.roi,{x,y,step,w,h}=exposureBounds(rule),inside=new Uint8Array(w*h);
  for(let row=0;row<h;row++)for(let col=0;col<w;col++) {
    const px=x+(col+.5)*step,py=y+(row+.5)*step;let contained=false;
    for(let i=0,j=p.length-1;i<p.length;j=i++){
      const a=p[i],b=p[j];if((a[1]>py)!==(b[1]>py) && px<(b[0]-a[0])*(py-a[1])/(b[1]-a[1])+a[0])contained=!contained;
    }
    inside[row*w+col]=+contained;
  }
  return {x,y,w,h,step,inside};
}

export function classifyExposure(grid,restFront,front,back,others,unclipped,union,otherVisibility=null,possibleThrough=null) {
  const counts={complete:0,missing:0,otherForeground:0,maskedGeometry:0,partial:0};
  let translucentGaps=0;
  for(let i=0;i<grid.inside.length;i++){
    if(!grid.inside[i]||restFront[i]<254||front[i]>4)continue;
    if(otherVisibility)otherVisibility[i]|=others[i]>=251?1:2;
    if(others[i]>=251){counts.otherForeground++;continue;}
    if(others[i]>4 || (back[i]>4 && back[i]<251)){
      if(back[i]<=4&&unclipped?.[i]>4){counts.maskedGeometry++;continue;}
      counts.partial++;
      if(possibleThrough&&others[i]>4&&back[i]<=4){possibleThrough[i]=1;translucentGaps++;}
      continue;
    }
    if(back[i]>=251)counts.complete++;
    else if(unclipped && unclipped[i]>4)counts.maskedGeometry++;
    else{counts.missing++;if(union)union[i]=1;}
  }
  if(translucentGaps)counts.translucentGaps=translucentGaps;
  return counts;
}

// Source geometry establishes that paint is absent. The final composite establishes whether it is visible.
export function orderCandidates(grid,restFront,back,unclipped,possible,otherVisibility) {
  const counts={complete:0,missing:0,otherForeground:0,maskedGeometry:0,partial:0,orderCandidates:0};
  for(let i=0;i<grid.inside.length;i++){
    if(!grid.inside[i]||restFront[i]<254)continue;
    if(otherVisibility)otherVisibility[i]|=2;
    if(back[i]>4)continue;
    if(unclipped?.[i]>4){counts.maskedGeometry++;continue;}
    possible[i]=1;counts.orderCandidates++;
  }
  return counts;
}

// Keep only requested holes connected to the named material across at most one antialiased edge pixel.
export function supportedPixels(grid,union,material,restFront) {
  const {w,h}=grid,out=new Uint8Array(union.length),seen=new Uint8Array(union.length);let unsupported=0;
  function neighbors(i) {
    const a=[];if(i%w)a.push(i-1);if(i%w!==w-1)a.push(i+1);if(i>=w)a.push(i-w);if(i+w<w*h)a.push(i+w);return a;
  }
  for(let i=0;i<union.length;i++){
    if(!union[i]||seen[i])continue;
    const component=[i];seen[i]=1;let touches=false;
    for(let k=0;k<component.length;k++)for(const n of neighbors(component[k])){
      if(union[n]&&!seen[n]){seen[n]=1;component.push(n);}
      if(material[n]>4 || neighbors(n).some(j=>material[j]>=251))touches=true;
    }
    if(touches)for(const j of component)out[j]=1;else unsupported+=component.length;
  }
  // Join the existing painted boundary beneath the opaque rest foreground. This band is at most one cell.
  for(let i=0;i<out.length;i++)if(!out[i]&&material[i]>4&&restFront[i]>=254&&grid.inside[i]&&neighbors(i).some(j=>union[j]&&out[j]))out[i]=1;
  return {mask:out,unsupported};
}

// Bound the edit-path approximation in the measured local grid, independently of SVG scaling.
function fitBorder(points,pitch,tolerance=.55) {
  if(points.length<=4)return points;
  const xy=id=>[id%pitch,Math.floor(id/pitch)], coords=points.map(xy);
  const dist=(p,a,b)=>{const dx=b[0]-a[0],dy=b[1]-a[1],px=p[0]-a[0],py=p[1]-a[1];
    const t=Math.max(0,Math.min(1,(px*dx+py*dy)/(dx*dx+dy*dy||1)));return Math.hypot(px-t*dx,py-t*dy);};
  let far=1;for(let i=2;i<points.length;i++)if(dist(coords[i],coords[0],coords[0])>dist(coords[far],coords[0],coords[0]))far=i;
  coords.push(coords[0]);const kept=new Set([0,far]),pending=[[0,far],[far,points.length]];
  while(pending.length){
    const [a,b]=pending.pop();let best=tolerance,pivot=-1;
    for(let i=a+1;i<b;i++){const d=dist(coords[i],coords[a],coords[b]);if(d>best){best=d;pivot=i;}}
    if(pivot>=0){kept.add(pivot);pending.push([a,pivot],[pivot,b]);}
  }
  return kept.size>=3?points.filter((_,i)=>kept.has(i)):points;
}

export function traceExposure(grid,mask,local) {
  const {w,h,x,y,step}=grid,pitch=w+1,edges=new Map();
  function edge(a,b){if(!edges.has(a))edges.set(a,[]);edges.get(a).push(b);}
  for(let row=0;row<h;row++)for(let col=0;col<w;col++){
    const i=row*w+col;if(!mask[i])continue;const a=row*pitch+col,b=a+1,c=b+pitch,d=a+pitch;
    if(!row||!mask[i-w])edge(a,b);if(col===w-1||!mask[i+1])edge(b,c);
    if(row===h-1||!mask[i+w])edge(c,d);if(!col||!mask[i-1])edge(d,a);
  }
  const direction=d=>d===1?0:d===pitch?1:d===-1?2:3;
  const turn=[1,0,3,2],paths=[];let vertices=0;
  function point(id){const px=x+(id%pitch)*step,py=y+Math.floor(id/pitch)*step;
    return [local[0]*px+local[2]*py+local[4],local[1]*px+local[3]*py+local[5]].map(v=>+v.toFixed(6)).join(' ');}
  while(edges.size){
    const start=edges.keys().next().value,loop=[];let current=start,previous=null;
    do {
      const options=edges.get(current);if(!options?.length)throw Error('显露轮廓未闭合');
      let j=0;
      if(options.length>1 && previous!==null){
        const from=direction(current-previous),dirs=options.map(n=>direction(n-current));
        j=dirs.indexOf((from+turn.find(t=>dirs.includes((from+t)%4)))%4);
      }
      loop.push(current);previous=current;current=options.splice(j,1)[0];if(!options.length)edges.delete(previous);
    }while(current!==start);
    const corners=loop.filter((v,i)=>v-loop[(i+loop.length-1)%loop.length]!==loop[(i+1)%loop.length]-v);
    if(corners.length>=3){const fitted=fitBorder(corners,pitch);vertices+=fitted.length;paths.push('M'+fitted.map(point).join('L')+'Z');}
  }
  return {d:paths.join(''),vertices};
}
