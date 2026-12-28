import {checkCage} from './modeling-check.mjs';
import {transferMap} from './material-transfer.mjs';
import {transferInfluences,transformInfluences} from './skin-influences.mjs';
import {constraintRest} from './animated-constraints.mjs';

export function partSpace([x,y,w,h],[u,v,width,height],mirror=false){
  if(![w,h,width,height].every(n=>n>0&&Number.isFinite(n)))throw Error('模板部件缺少有效边界');
  const dx=(mirror?-1:1)*width/w,dy=height/h,origin=u+(mirror?width:0);
  const vector=([a,b])=>[a*dx,b*dy];
  const point=([a,b])=>[origin+(a-x)*dx,v+(b-y)*dy];
  const inverse=([a,b])=>[x+(a-origin)/dx,y+(b-v)/dy];
  function mesh(source){
    checkCage(source);
    const triangles=source.triangles.map(([a,b,c])=>mirror?[a,c,b]:[a,b,c]);
    return {...source,vertices:source.vertices.map(point),triangles};
  }
  function material(source,dest,tolerance){
    if(!source||!dest)throw Error('需提供源材料网格并在目标部件建立网格');
    checkCage(source);checkCage(dest);
    const map=transferMap(source,dest.vertices.map(inverse),tolerance);
    return {...map,offsets:values=>map.vectors(values).map(vector)};
  }
  return {point,vector,mesh,material,mirror};
}

export function skinMaterial(space,source,mesh,tolerance,bone=id=>id){
  const material=space.material(source.mesh,mesh,tolerance);
  function deform(values){
    const points=material.offsets(values);
    if(values.some(p=>p[2])){
      const extra=transferInfluences(source,values.map(p=>p[2]),material);
      extra.forEach((row,i)=>{
        if(Object.keys(row).length)points[i].push(transformInfluences(row,space.vector,bone));
      });
    }
    return points;
  }
  return {...material,deform};
}

export function axisMapping(parameters,rig,map,id){
  const name=map[id]??id,src=parameters[id],dest=rig.parameters[name];
  if(!dest||!src||!(src.max>src.min))return null;
  const factor=(dest.max-dest.min)/(src.max-src.min);
  const convert=n=>n===src.max?dest.max:dest.min+(n-src.min)*factor;
  return {name,convert,factor,neutral:src.default??0};
}

export function constraintMotion(source,dest,channel,mirror,scale=1){
  if(channel==='targetX'||channel==='targetY'){
    const a=constraintRest(source,channel),b=constraintRest(dest,channel);
    const factor=mirror&&channel==='targetX'?-scale:scale;
    return v=>b+factor*(v-a);
  }
  if(mirror&&['bend','angleOffset','wind','forceX'].includes(channel))return v=>-v;
  if(channel==='spacing'||channel==='position'){
    const key=channel+'Mode';
    if((source[key]??'fixed')!==(dest[key]??'fixed'))throw Error('导向位置或间距的单位不同');
  }
  if(channel==='softness'||channel==='spacing'&&!['percent','proportional'].includes(dest.spacingMode)||channel==='position'&&dest.positionMode!=='percent')
    return v=>v*scale;
  return v=>v;
}

export function shapeOffsets(vector,bone){
  return values=>values.map(p=>p[2]?[...vector(p),transformInfluences(p[2],vector,bone)]:vector(p));
}
