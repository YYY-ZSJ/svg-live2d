import {checkCageBounds,signedArea} from './keyforms.mjs';

function limits(vertices){
  let [left,top]=vertices[0],right=left,bottom=top;
  for(const [x,y] of vertices){left=Math.min(left,x);right=Math.max(right,x);top=Math.min(top,y);bottom=Math.max(bottom,y);}
  return [left,top,right,bottom];
}

export function cageBounds(vertices){const [x,y,r,b]=limits(vertices);return [x,y,r-x,b-y];}

// Subtracting a captured origin to display a width and adding it back may lose an ulp.
const align=(edge,old)=>Math.abs(edge-old)<=4*Number.EPSILON*Math.max(1,Math.abs(edge),Math.abs(old))?old:edge;

// Only sides crossed by the local artwork get the optional binding margin.
export function extensionBounds(vertices,[a,b,c,d],margin=0){
  const [x,y,r,s]=limits(vertices);
  const left=align(a,x)<x?a-margin:x,top=align(b,y)<y?b-margin:y;
  const right=align(c,r)>r?c+margin:r,bottom=align(d,s)>s?d+margin:s;
  if(left!==x||top!==y||right!==r||bottom!==s)return [left,top,right-left,bottom-top];
}

// Preserve every original triangle. Only the strip outside the current cage receives new faces.
function outerStrip(mesh,bounds,faces){
  checkCageBounds(bounds);
  const [x,y,w,h]=bounds,[a,b,c,d]=limits(mesh.vertices);
  if(!Number.isFinite(x+w)||!Number.isFinite(y+h))throw Error('扩边后的网格坐标超出范围');
  const right=align(x+w,c),bottom=align(y+h,d);
  if(x>a||y>b||right<c||bottom<d||x===a&&y===b&&right===c&&bottom===d)
    throw Error('新范围须包含原网格，并至少向外扩展一边');
  const vertices=[...mesh.vertices],triangles=[...mesh.triangles],copies=[],outer=new Map();
  function project(i){
    if(outer.has(i))return outer.get(i);
    const [u,v]=vertices[i],px=u===a?x:u===c?right:u,py=v===b?y:v===d?bottom:v;
    if(px===u&&py===v)return i;
    const index=vertices.length;vertices.push([px,py]);copies.push(i);outer.set(i,index);return index;
  }
  for(const adjacent of faces.values()){
    if(adjacent.length!==1)continue;
    const {a:i,b:j}=adjacent[0],p=vertices[i],q=vertices[j];
    if(!(p[0]===q[0]&&(p[0]===a||p[0]===c)||p[1]===q[1]&&(p[1]===b||p[1]===d)))
      throw Error('扩边需要外缘沿局部矩形排列的网格；请检查非矩形边界和内部孔洞');
    const outsideI=project(i),outsideJ=project(j);
    for(const tri of [[j,i,outsideI],[j,outsideI,outsideJ]])if(signedArea(tri.map(k=>vertices[k]))>0)triangles.push(tri);
  }
  return {mesh:{...mesh,vertices,triangles},copies};
}

export function extendSkin(skin,bounds,faces,forms){
  const {mesh,copies}=outerStrip(skin.mesh,bounds,faces),next={...skin,mesh},first=skin.mesh.vertices.length;
  const extend=rows=>[...rows,...copies.map(i=>structuredClone(rows[i]))];
  if(skin.vertexWeights)next.vertexWeights=extend(skin.vertexWeights);
  if(skin.bindOffsets)next.bindOffsets=extend(skin.bindOffsets);
  if(skin.weightLocks)next.weightLocks=Object.fromEntries(Object.entries(skin.weightLocks).map(([bone,locked])=>[bone,
    locked===true?true:[...locked,...copies.flatMap((parent,i)=>locked.includes(parent)?[first+i]:[])]]));
  return {skin:next,copies,forms:forms.map(f=>f.target!==skin.target||!f.keys.some(k=>k.value.offsets)?f:{...f,
    keys:f.keys.map(k=>k.value.offsets?{...k,value:{...k.value,offsets:extend(k.value.offsets)}}:k)})};
}
