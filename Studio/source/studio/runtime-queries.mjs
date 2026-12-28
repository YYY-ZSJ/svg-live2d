function inside([x,y],polygon){
  let hit=false;
  for(let i=0,j=polygon.length-1;i<polygon.length;j=i++){
    const [a,b]=polygon[i],[c,d]=polygon[j];
    if((b>y)!==(d>y)&&x<(c-a)*(y-b)/(d-b)+a)hit=!hit;
  }
  return hit;
}
export function attachmentQueries(read){
  function matrix(){
    const {screen,svg}=read(),m=screen?.()??svg?.getScreenCTM();
    if(!m)throw Error('坐标换算需要已挂载的角色');
    return m;
  }
  function transform(m,point){
    const {x,y}=new DOMPoint(...point).matrixTransform(m);
    if(!Number.isFinite(x)||!Number.isFinite(y))throw Error('无法换算奇异坐标系');
    return [x,y];
  }
  const toScreen=p=>transform(matrix(),p),toLocal=p=>transform(matrix().inverse(),p);
  function attachment(id,{screen=false}={}){
    const a=read().attachments[id];if(!a?.active)return null;
    if(!screen||a.kind==='clip'&&!a.points)return structuredClone(a);
    const m=matrix();
    if(a.points)return {...structuredClone(a),points:a.points.map(p=>transform(m,p))};
    const rad=a.angle*Math.PI/180,point=transform(m,a.point);
    const next=transform(m,[a.point[0]+Math.cos(rad),a.point[1]+Math.sin(rad)]);
    return {...a,point,angle:Math.atan2(next[1]-point[1],next[0]-point[0])*180/Math.PI};
  }
  function hitTest(point,{screen=true}={}){
    const p=screen?toLocal(point):point;
    return Object.entries(read().attachments).filter(([,a])=>a.active&&a.kind==='bounds'&&inside(p,a.points)).map(([id])=>id);
  }
  function clipTest(id,point,{screen=true,target}={}){
    const clip=read().attachments[id];
    if(!clip?.active||clip.kind!=='clip'||!clip.points)return null;
    if(target!==undefined&&!(clip.targets??[clip.target]).includes(target))return true;
    return inside(screen?toLocal(point):point,clip.points)!==clip.inverse;
  }
  return {screenMatrix:matrix,toScreen,toLocal,attachment,hitTest,clipTest};
}
