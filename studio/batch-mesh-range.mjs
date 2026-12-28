// Work in atlas UV space. Posed vertices can move far from their rest
// positions, but a face always samples within its three material coordinates.
function visibleFaces({indices,uv,page,region,ink},pages,guard){
  const {width,height}=pages[page],{x,y}=region;
  const left=(x+ink[0]-guard)/width,right=(x+ink[2]+guard)/width;
  const top=(y+ink[1]-guard)/height,bottom=(y+ink[3]+guard)/height;
  const keep=[];
  for(let i=0;i<indices.length;i+=3){
    const a=indices[i],b=indices[i+1],c=indices[i+2];
    const u=uv[a],v=uv[b],w=uv[c];
    if(Math.max(u[0],v[0],w[0])<left||Math.min(u[0],v[0],w[0])>right||
       Math.max(u[1],v[1],w[1])<top||Math.min(u[1],v[1],w[1])>bottom)continue;
    keep.push(a,b,c);
  }
  return keep;
}

// Only compact the upload. Editing, collision queries, and the shared worker
// buffer retain the complete mesh and its original vertex numbers.
export function compactSurface(layer,pages,guard){
  if(!layer.mesh||layer.outer||!layer.indices?.length)return;
  if(!layer.ink&&layer.indices.length===layer.surface.skin.mesh.triangles.length*3)return;
  const faces=layer.ink?visibleFaces(layer,pages,guard):layer.indices;
  if(!faces.length)return;
  const remap=new Int32Array(layer.positions.length).fill(-1);
  for(const i of faces)remap[i]=0;
  const ids=[];
  for(let i=0;i<remap.length;i++)if(remap[i]===0){
    remap[i]=ids.length;ids.push(i);
  }
  if(ids.length===layer.positions.length){
    layer.indices=faces;
    return;
  }
  layer.vertexIds=ids;
  layer.positions=ids.map(i=>layer.positions[i]);
  layer.uv=ids.map(i=>layer.uv[i]);
  layer.indices=faces.map(i=>remap[i]);
}