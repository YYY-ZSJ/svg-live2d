// Passed to Playwright by ink_proof.py inside the project's own offline player.
async function inkProof({surface,stroke,width,materialWidth}){
  const {importDrawing}=await import('studio/svg-dom.mjs');
  const {mountDrawing}=await import('studio/runtime.mjs');
  const {sampleMotion}=await import('studio/motion-runtime.mjs');
  const {sampleSize}=await import('studio/export-raster.mjs');
  const {reviewModelIdentity}=await import('studio/review-clock.mjs');
  const {sampleRgba,relativeSpace}=await import('studio/exposure-render.mjs');
  const {inverseSurfaceMap}=await import('studio/exposure-mesh.mjs');
  const {at}=await import('studio/geometry.mjs');
  const model=studio.snapshot(),[x,y,w,h]=model.view;
  const height=Math.round(width*h/w),step=w/materialWidth;
  sampleSize(width,height);
  sampleSize(materialWidth,Math.round(h/step));
  document.body.replaceChildren();
  document.querySelectorAll('head style').forEach(s=>s.remove());
  document.body.style.margin=0;
  function host(width,height){
    const box=document.createElement('div');
    box.style.cssText='position:absolute;left:0;top:0;width:'+width+'px;height:'+height+'px';
    document.body.append(box);
    return box.attachShadow({mode:'open'});
  }
  const raw=importDrawing(host(materialWidth,Math.round(h/step)),model.source.svg,model.view,model.resources);
  // The camera is applied after animation. Keep off-screen paint for strokes entering later.
  raw.style.overflow='visible';
  const owner=raw.getElementById(surface),ink=stroke?raw.getElementById(stroke):owner;
  if(!ink||!owner?.contains(ink))throw Error('笔触需要位于指定的原画网格组内');
  const scene=mountDrawing(host(width,height),model);
  function pose(time,check=true){
    const {modeling}=scene.draw(sampleMotion(model,time),{animation:true,time,inspectGeometry:true});
    const map=modeling.meshes[surface]?.surfaceMap;
    if(!map)throw Error('需要绑定三角网格、曲面或链接材质的 SVG 图层 '+surface);
    for(const [id,mesh] of Object.entries(modeling.meshes)){
      const other=raw.getElementById(id);
      if(id===surface||mesh.affine||!other)continue;
      if(other.contains(owner)||ink.contains(other)||other.contains(ink))
        throw Error('独立笔触校样暂不支持嵌套变形 '+id);
    }
    if(check)inverseSurfaceMap(map,modeling.folded[surface]);
    return map;
  }
  const {source,triangles}=pose(0,false);
  const local=relativeSpace(raw,owner),corners=source.map(p=>at(local,p));
  // Keep the source camera's texel phase when extending to off-camera vertices.
  function range(k,start,size){
    const values=corners.map(p=>(p[k]-start)/step);
    const a=Math.min(0,Math.floor(Math.min(...values))-2);
    const b=Math.max(Math.ceil(size/step),Math.ceil(Math.max(...values))+2);
    return [start+a*step,b-a];
  }
  const [left,cols]=range(0,x,w),[top,rows]=range(1,y,h);
  sampleSize(cols,rows);
  const grid={x:left,y:top,w:cols,h:rows,step};
  const rgba=await sampleRgba(raw,raw,grid,[ink]);
  const buffer=document.createElement('canvas');
  buffer.width=cols;buffer.height=rows;
  buffer.getContext('2d').putImageData(new ImageData(rgba,cols,rows),0,0);
  const uv=corners.map(([u,v])=>[(u-left)/step,(v-top)/step]);
  function frame(time){
    const map=pose(time),m=scene.svg.getScreenCTM();
    const pixels=map.svg.map(([x,y])=>[m.a*x+m.c*y+m.e,m.b*x+m.d*y+m.f]);
    return {pixels,map};
  }
  return {frame,info:{source,triangles,uv,grid,width,height,referenceHeight:Math.round(materialWidth*h/w),
    duration:model.animation.duration,identity:reviewModelIdentity(model)},
    texture:buffer.toDataURL().split(',')[1]};
}
