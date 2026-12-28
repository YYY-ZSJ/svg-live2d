import {at} from './geometry.mjs';
import {pathSegments} from './path-data.mjs';

function extend(box,[x,y]){
  box[0]=Math.min(box[0],x);box[1]=Math.min(box[1],y);
  box[2]=Math.max(box[2],x);box[3]=Math.max(box[3],y);
}
const empty=()=>[Infinity,Infinity,-Infinity,-Infinity];

// Leave split decisions and prebuilt static pieces on their original grid.
// Trim the other dynamic tiles by whole texels of the coarsest mip only.
export function trimOutlineGrid(full,tight,margin){
  const {x,y,w,h,step}=full;
  const trim=pixels=>Math.floor(Math.round(pixels)/margin)*margin;
  const dx=(tight.x-x)/step,dy=(tight.y-y)/step;
  const left=trim(dx),top=trim(dy);
  return {x:x+left*step,y:y+top*step,step,
    w:w-left-trim(w-tight.w-dx),h:h-top-trim(h-tight.h-dy)};
}

// Include the whole contour, even if just one handle moves. This also
// covers the implicit closing edge of a filled open path and strokes after Z.
function movingBounds(d,forms,basis,pad){
  const moved=new Set(forms.flatMap(f=>f.refs.map(([i])=>i)));
  const segments=pathSegments(d),box=empty();
  let first=0,active=false;
  for(let i=0;i<=segments.length;i++){
    if(!segments[i]||segments[i].type==='M'){
      if(active)for(let j=first;j<i;j++){
        const {end,c1,c2,q}=segments[j];
        for(const p of [end,c1,c2,q])if(p)extend(box,p);
      }
      first=i;active=false;
    }
    if(moved.has(i))active=true;
  }
  const [l,t,r,b]=box,result=empty();
  for(const x of [l-pad,r+pad])for(const y of [t-pad,b+pad])extend(result,at(basis,[x,y]));
  return result;
}

// Split only on original triangle edges. No second layer covers the same
// triangle. Each moving triangle retains the full drawing, including holes
// and static strokes that intersect it.
export function outlineRegion({full,basis,d,pad,variableBox},forms,surface,margin){
  // A moved island can recolour even distant islands of the same path.
  if(variableBox)return;
  const {x,y,w,h,step}=full;
  const {vertices,triangles}=surface.skin.mesh;
  const points=vertices.map(p=>at(surface.root,p));
  const [l,t,r,b]=movingBounds(d,forms,basis,pad),guard=margin*2*step;
  const active=[],still=[],bounds=empty();
  for(const face of triangles){
    const out=face.every(i=>points[i][0]<l-guard)||face.every(i=>points[i][0]>r+guard)||
      face.every(i=>points[i][1]<t-guard)||face.every(i=>points[i][1]>b+guard);
    if(out){still.push(...face);continue;}
    active.push(...face);
    for(const i of face)extend(bounds,points[i]);
  }
  if(!active.length||!still.length)return;
  const edge=(n,base,round)=>round((n-base)/step/margin)*margin;
  const left=Math.max(0,edge(bounds[0],x,Math.floor)-margin);
  const top=Math.max(0,edge(bounds[1],y,Math.floor)-margin);
  const width=Math.min(w,edge(bounds[2],x,Math.ceil)+margin)-left;
  const height=Math.min(h,edge(bounds[3],y,Math.ceil)+margin)-top;
  // A shared static tile plus two actors must cost less than two full tiles.
  if(2*width*height>=w*h)return;
  return {active,still,grid:{x:x+left*step,y:y+top*step,w:width,h:height,step}};
}
