// Static AABBs in parent material space. Split the longer axis at the median
// so very thin triangles cannot fill an entire two-dimensional grid.
const leafSize=12;
function tree(cells){
  const box={x:Infinity,y:Infinity,right:-Infinity,bottom:-Infinity};
  for(const c of cells){
    box.x=Math.min(box.x,c.x);box.right=Math.max(box.right,c.right);
    box.y=Math.min(box.y,c.y);box.bottom=Math.max(box.bottom,c.bottom);
  }
  if(cells.length<=leafSize)return {...box,cells};
  const half=cells.length>>1;
  cells.sort(box.right-box.x>=box.bottom-box.y?
    (a,b)=>a.x+a.right-b.x-b.right:(a,b)=>a.y+a.bottom-b.y-b.bottom);
  return {...box,a:tree(cells.slice(0,half)),b:tree(cells.slice(half))};
}
export function cageIndex({skin,basis}){
  const {triangles,vertices}=skin.mesh;
  const cells=triangles.map(([i,j,k],index)=>{
    const a=vertices[i],b=vertices[j],c=vertices[k];
    return {index,inverse:basis[index],i,j,k,
      x:Math.min(a[0],b[0],c[0]),y:Math.min(a[1],b[1],c[1]),
      right:Math.max(a[0],b[0],c[0]),bottom:Math.max(a[1],b[1],c[1])};
  });
  return {cells,root:tree([...cells])};
}

function query(node,x,y,right,bottom,items,face){
  if(node.x>=right||node.right<=x||node.y>=bottom||node.bottom<=y)return;
  if(!node.cells){
    query(node.a,x,y,right,bottom,items,face);
    query(node.b,x,y,right,bottom,items,face);
    return;
  }
  for(const c of node.cells){
    if(c.x>=right||c.right<=x||c.y>=bottom||c.bottom<=y)continue;
    items[c.index].push(face);
  }
}

// Replay in original parent-face order, and within each face in child order.
export function matchTriangles(root,points,indices,items){
  for(const bucket of items)bucket.length=0;
  for(let i=0;i<indices.length;i+=3){
    const a=points[indices[i]],b=points[indices[i+1]],c=points[indices[i+2]];
    query(root,Math.min(a[0],b[0],c[0]),Math.min(a[1],b[1],c[1]),
      Math.max(a[0],b[0],c[0]),Math.max(a[1],b[1],c[1]),items,i);
  }
}
