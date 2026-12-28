// Positions and alpha vary with the pose. A layer keeps the same UV and clip
// slots when a neighbour disappears, swaps attachments or changes draw order.
const bytes=Float32Array.BYTES_PER_ELEMENT;
const poseStride=3;

function sameClip(a,b){
  return a[0]===b[0]&&a[1]===b[1]&&a[2]===b[2]&&a[3]===b[3];
}

function vertexStream(gl,layout,location){
  const handle=gl.createBuffer(),stride=layout.reduce((s,v)=>s+v,0);
  gl.bindBuffer(gl.ARRAY_BUFFER,handle);
  let offset=0;
  for(const size of layout){
    gl.enableVertexAttribArray(location);
    gl.vertexAttribPointer(location++,size,gl.FLOAT,false,stride*bytes,offset*bytes);offset+=size;
  }
  function allocate(count){
    const data=new Float32Array(count*stride);
    gl.bindBuffer(gl.ARRAY_BUFFER,handle);
    gl.bufferData(gl.ARRAY_BUFFER,data.byteLength,gl.DYNAMIC_DRAW);
    return data;
  }
  function upload(data,from,to){
    if(to<=from)return 0;
    gl.bindBuffer(gl.ARRAY_BUFFER,handle);
    gl.bufferSubData(gl.ARRAY_BUFFER,from*bytes,data,from,to-from);
    return (to-from)*bytes;
  }
  return {stride,allocate,upload,dispose:()=>gl.deleteBuffer(handle)};
}

export function batchGeometry(gl,{layers,stencils=[],tinted=true,twoTone}){
  const masks=stencils.filter(l=>l.surface||l.replays);
  if(masks.length)layers=layers.concat(masks);
  const layout=tinted?[2,4,3,3]:[2,4],eyes=layers.some(l=>l.create);
  if(eyes)layout[0]=3;
  if(twoTone)layout.push(3,3);
  const pose=vertexStream(gl,[poseStride],0),style=vertexStream(gl,layout,1),faces=gl.createBuffer();
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,faces);
  const starts=new Map(),appearances=[],prior=[];
  let vertexCapacity=0,indexCapacity=0;
  for(const [i,layer] of layers.entries()){
    starts.set(layer,{i,base:vertexCapacity});
    vertexCapacity+=layer.positions?.length??0;
    indexCapacity+=(layer.indices?.length??0)*(1+(layer.replays??0));
  }
  let positions=new Float32Array(),attributes=new Float32Array(),indices=new Uint16Array();
  let vertices,cursor,drawIndex,poseEnd,firstFace,lastFace,firstStyle,lastStyle,tail;
  const reserve=n=>n>0?2**Math.ceil(Math.log2(n)):0;

  function begin(count,extra){
    vertices=cursor=drawIndex=poseEnd=lastStyle=lastFace=0;
    firstFace=firstStyle=Infinity;
    // Keep fixed slots stable. Clipped triangles use a variable tail, rounded up
    // independently of the static capacity to avoid allocations on every pose.
    tail=vertexCapacity*count;
    const size=tail+reserve(extra?.vertices),indexSize=count*indexCapacity+reserve(extra?.indices);
    if(size*poseStride<=positions.length&&indexSize<=indices.length)return;
    prior.length=appearances.length=0;
    const capacity=Math.max(size,positions.length/poseStride);
    positions=pose.allocate(capacity);attributes=style.allocate(capacity);
    // WebGL2 reserves the largest index for primitive restart.
    const Index=capacity<=0xffff?Uint16Array:Uint32Array;
    indices=new Index(Math.max(indices.length,indexSize));
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,indices.byteLength,gl.DYNAMIC_DRAW);
  }

  function writeStyle(start,uv,clip,tint,slot,index){
    let i=start*style.stride;
    firstStyle=Math.min(firstStyle,i);
    for(let j=0;j<uv.length;j++){
      const coord=uv[j];
      attributes[i++]=coord[0];attributes[i++]=coord[1];
      if(eyes)attributes[i++]=index;
      attributes[i++]=clip[0];attributes[i++]=clip[1];attributes[i++]=clip[2];attributes[i++]=clip[3];
      if(!tinted)continue;
      for(let k=0;k<6;k++)attributes[i++]=tint[k];
      if(twoTone)for(let k=0;k<6;k++)attributes[i++]=slot[k];
    }
    lastStyle=Math.max(lastStyle,i);
  }

  function writeOrder(triangles,start,dynamic){
    const old=prior[drawIndex]??={};
    if(!dynamic&&old.triangles===triangles&&old.start===start&&old.at===cursor)cursor+=triangles.length;
    else{
      old.triangles=triangles;old.start=start;old.at=cursor;
      firstFace=Math.min(firstFace,cursor);
      for(let j=0;j<triangles.length;j++)indices[cursor++]=start+triangles[j];
      lastFace=cursor;
    }
    drawIndex++;
  }

  function writeStamps(i,copies,m,corners,alpha){
    for(let j=0;j<copies.length;j++){
      const k=copies[j].matrix,opacity=alpha*copies[j].alpha;
      for(let n=0;n<4;n++){
        const p=corners[n],x=k[0]*p[0]+k[2]*p[1]+k[4],y=k[1]*p[0]+k[3]*p[1]+k[5];
        positions[i++]=m[0]*x+m[2]*y+m[4];positions[i++]=m[1]*x+m[3]*y+m[5];positions[i++]=opacity;
      }
    }
    return i;
  }
  function draw(index,layer,m,coords,uv,clip,tint,alpha,slot){
    const entry=starts.get(layer.sourceLayer??layer),key=index*layers.length+entry.i;
    const start=layer.sourceLayer?tail:index*vertexCapacity+entry.base;
    const old=appearances[key];
    if(layer.sourceLayer)tail+=coords.length;
    if(layer.sourceLayer||!old||old.start!==start||old.uv!==uv||old.tint!==tint||old.slot!==slot||!sameClip(old.clip,clip)){
      writeStyle(start,uv,clip,tint,slot,index);
      appearances[key]={start,uv,clip,tint,slot};
    }
    writeOrder(layer.indices,start,layer.sourceLayer);
    let i=start*poseStride;
    const [a,b,c,d,e,f]=m;
    const ids=coords===layer.positions?undefined:layer.vertexIds;
    const count=ids?.length??coords.length;
    if(layer.stamps)i=writeStamps(i,layer.stamps.placements,m,coords,alpha);
    else if(coords.data){
      const {data,offset}=coords;
      for(let j=0;j<count;j++){
        const k=offset+2*(ids?ids[j]:j);
        const x=data[k],y=data[k+1];
        positions[i++]=a*x+c*y+e;positions[i++]=b*x+d*y+f;positions[i++]=alpha;
      }
    }else for(let j=0;j<count;j++){
      const p=coords[ids?ids[j]:j],x=p[0],y=p[1];
      positions[i++]=a*x+c*y+e;positions[i++]=b*x+d*y+f;positions[i++]=alpha;
    }
    vertices+=layer.stamps?layer.positions.length:count;
    poseEnd=Math.max(poseEnd,i);
  }

  function upload(){
    prior.length=drawIndex;
    const vertexUploadBytes=pose.upload(positions,0,poseEnd)+style.upload(attributes,firstStyle,lastStyle);
    let uploadBytes=vertexUploadBytes;
    if(lastFace>firstFace){
      const width=indices.BYTES_PER_ELEMENT;
      gl.bufferSubData(gl.ELEMENT_ARRAY_BUFFER,firstFace*width,indices,firstFace,lastFace-firstFace);
      uploadBytes+=(lastFace-firstFace)*width;
    }
    return {vertices,triangles:cursor/3,uploadBytes,vertexUploadBytes,fullVertexBytes:vertices*(poseStride+style.stride)*bytes,
      bufferBytes:positions.byteLength+attributes.byteLength+indices.byteLength};
  }

  function drawRange(first,count){
    const type=indices instanceof Uint16Array?gl.UNSIGNED_SHORT:gl.UNSIGNED_INT;
    gl.drawElements(gl.TRIANGLES,count,type,first*indices.BYTES_PER_ELEMENT);
  }
  function dispose(){
    prior.length=appearances.length=0;starts.clear();
    pose.dispose();style.dispose();gl.deleteBuffer(faces);
    positions=attributes=new Float32Array();indices=new Uint16Array();
  }
  return {begin,draw,upload,drawRange,dispose,get indexCount(){return cursor;}};
}
