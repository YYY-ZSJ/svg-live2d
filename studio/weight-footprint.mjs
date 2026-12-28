const fraction=n=>Number.isFinite(n)&&n>=0&&n<=1;

// Accumulate nearest points on segments, not repeated dabs. Pen pressure is
// interpolated at that point. A retrace at equal distance uses the firmer pass.
export function weightFootprint(vertices,{radius,falloff='linear',feather=1}){
  if(!Number.isFinite(radius)||radius<=0||!['linear','constant'].includes(falloff)||!fraction(feather))
    throw Error('需要正半径、有效衰减和 0 到 1 的柔边比例');
  const width=falloff==='constant'?0:radius*feather;
  const distance=new Float64Array(vertices.length).fill(radius);
  const error=new Float64Array(vertices.length),force=new Float64Array(vertices.length);
  let previous,prior;
  function add(point,pressure=1){
    if(!Array.isArray(point)||point.length!==2||!point.every(Number.isFinite))throw Error('需要源局部二维笔迹');
    if(!fraction(pressure))throw Error('笔压必须在 0 到 1 之间');
    const [x,y]=previous??point,dx=point[0]-x,dy=point[1]-y,length=Math.hypot(dx,dy);
    // A rounded subdivision point can stray perpendicular to the segment.
    // Only count coordinate uncertainty projected onto that normal.
    const normalScale=length?(Math.max(Math.abs(x),Math.abs(point[0]))*Math.abs(dy)+
      Math.max(Math.abs(y),Math.abs(point[1]))*Math.abs(dx))/length:0;
    const lowX=Math.min(x,point[0])-radius,highX=Math.max(x,point[0])+radius;
    const lowY=Math.min(y,point[1])-radius,highY=Math.max(y,point[1])+radius;
    for(let i=0;i<vertices.length;i++){
      const [u,v]=vertices[i];
      if(u<lowX||u>highX||v<lowY||v>highY)continue;
      const ax=u-x,ay=v-y,bx=u-point[0],by=v-point[1];
      const from=ax*dx+ay*dy,to=-(bx*dx+by*dy);
      let d,weight;
      if(from<=0||to<=0){
        const end=to<=0;
        d=Math.sqrt(end?bx*bx+by*by:ax*ax+ay*ay);
        weight=end?pressure:prior;
      }else{
        // A reversed segment exchanges the products without moving the sample.
        const a=ax*by,b=ay*bx;
        d=Math.abs(a-b)/length;
        weight=prior===pressure?pressure:(prior*to+pressure*from)/(from+to);
      }
      if(d>=radius)continue;
      // Include roundoff from both distance calculations only for pressure ties.
      const margin=Number.EPSILON*(normalScale+8*d),delta=d-distance[i],tolerance=margin+error[i];
      if(delta>tolerance)continue;
      force[i]=delta>=-tolerance?Math.max(force[i],weight):weight;
      if(delta<0){distance[i]=d;error[i]=margin;}
    }
    previous=point;prior=pressure;
  }
  function hits(){
    const result=[];
    for(let i=0;i<vertices.length;i++){
      if(!force[i])continue;
      const edge=width?Math.min(1,(radius-distance[i])/width):1;
      result.push([i,force[i]*edge]);
    }
    return result;
  }
  return {add,hits};
}

export function brushHits(vertices,path,radius,falloff,{feather,pressures}={}){
  if(!Array.isArray(path)||!path.length)throw Error('需要源局部笔迹');
  if(pressures!==undefined&&(!Array.isArray(pressures)||pressures.length!==path.length||!pressures.every(fraction)))
    throw Error('笔压须与笔迹逐点对应，范围是 0 到 1');
  const area=weightFootprint(vertices,{radius,falloff,feather});
  path.forEach((point,i)=>area.add(point,pressures?.[i]));
  return area.hits();
}
