// Compare at the export raster before video compression. Disappearing behind a
// caption and blending into an identical colour both give zero difference.
function difference(a,b){
  const channel=i=>Math.round(Math.abs(a[i]*a[3]-b[i]*b[3])/255);
  return Math.max(channel(0),channel(1),channel(2),Math.abs(a[3]-b[3]));
}

function pixel(canvas,[x,y]){
  if(x<0||y<0||x>=canvas.width||y>=canvas.height)return null;
  return [...canvas.getContext('2d').getImageData(Math.floor(x),Math.floor(y),1,1).data];
}

// All points in the same shot and actor share a single omission pass. The
// renderer reuses the canvas, so retain only the queried bytes between passes.
export async function sceneImpact(paint,samples){
  const base=await paint();
  const groups=new Map();
  const rows=samples.map(({stage,actors})=>{
    const rgba=pixel(base,stage),deltas=[];
    if(rgba)for(const [i,[shot,actor]] of actors.entries()){
      const key=shot+'/'+actor;
      if(!groups.has(key))groups.set(key,{shot,actor,points:[]});
      groups.get(key).points.push({stage,rgba,deltas,i});
    }
    return {rgba,deltas};
  });
  for(const {shot,actor,points} of groups.values()){
    const without=await paint({shot,actor});
    for(const {stage,rgba,deltas,i} of points)deltas[i]=difference(rgba,pixel(without,stage));
  }
  return {rows,actors:groups.size};
}
