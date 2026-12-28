import {overlayPage,textureBytes} from './atlas-layout.mjs';

// Every actor uses the same local coordinates. Array slices also keep the
// lowest mip of a small eye isolated from neighbouring actors' paint.
export function overlaySheet(gl,program,layers,configure,maxMip){
  const target=gl.TEXTURE_2D_ARRAY,limit=gl.getParameter(gl.MAX_TEXTURE_SIZE);
  const maxActors=gl.getParameter(gl.MAX_ARRAY_TEXTURE_LAYERS);
  const {width,height,regions}=overlayPage(layers,limit,1<<maxMip);
  const bytes=textureBytes({width,height},maxMip),slots=new Map();
  let texture,staging,source,pages=[];
  gl.uniform1i(gl.getUniformLocation(program,'overlay'),1);
  for(const {name:i,x,y} of regions){
    const layer=layers[i];
    const placeUV=uv=>uv.map(([u,v])=>[-(x+u*layer.width)/width,(y+v*layer.height)/height]);
    slots.set(layer,{i,x,y,placeUV,uv:placeUV(layer.uv)});
  }

  function createPage(){
    const canvas=document.createElement('canvas');
    canvas.width=width;canvas.height=height;
    return {canvas,ctx:canvas.getContext('2d'),prior:[],dirty:false};
  }
  function begin(count){
    if(count===pages.length)return;
    if(count>maxActors)throw Error('动态材质超出显卡纹理数组层数 '+maxActors);
    dispose();
    if(!count)return;
    pages=Array.from({length:count},createPage);
    gl.activeTexture(gl.TEXTURE1);
    texture=gl.createTexture();gl.bindTexture(target,texture);
    gl.texStorage3D(target,maxMip+1,gl.RGBA8,width,height,count);
    configure(target);
    // Direct canvas-to-array uploads can read each actor back to the CPU.
    // Reuse a single RGBA8 surface for GPU copies into individual slices.
    staging=gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D,staging);
    gl.texStorage2D(gl.TEXTURE_2D,1,gl.RGBA8,width,height);
    source=gl.createFramebuffer();
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER,source);
    gl.framebufferTexture2D(gl.READ_FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,staging,0);
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER,null);
    gl.activeTexture(gl.TEXTURE0);
  }
  function place(index,layer,eye){
    const page=pages[index],{ctx,prior}=page,slot=slots.get(layer.sourceLayer??layer);
    const {i,x,y}=slot,uv=layer.sourceLayer?slot.placeUV(layer.uv):slot.uv;
    const previous=prior[i];
    if(previous?.eye===eye&&previous.revision===eye.revision)return uv;
    ctx.clearRect(x,y,eye.width,eye.height);
    ctx.save();ctx.translate(x,y);
    ctx.beginPath();ctx.rect(0,0,eye.width,eye.height);ctx.clip();
    eye.draw(ctx);ctx.restore();
    page.dirty=true;prior[i]={eye,revision:eye.revision};
    return uv;
  }
  function flush(){
    let upload=0;
    if(!texture)return {bytes:0,textures:0,upload};
    if(pages.some(page=>page.dirty)){
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(target,texture);
      gl.bindTexture(gl.TEXTURE_2D,staging);
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER,source);
      for(const [i,page] of pages.entries())if(page.dirty){
        gl.texSubImage2D(gl.TEXTURE_2D,0,0,0,gl.RGBA,gl.UNSIGNED_BYTE,page.canvas);
        upload+=width*height*4;
        gl.copyTexSubImage3D(target,0,0,0,i,0,0,width,height);
        page.dirty=false;
      }
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER,null);
      if(maxMip)gl.generateMipmap(target);
      gl.activeTexture(gl.TEXTURE0);
    }
    return {texture,bytes:bytes*pages.length+width*height*4,textures:2,upload};
  }
  function dispose(){
    if(texture)gl.deleteTexture(texture);
    if(source)gl.deleteFramebuffer(source);
    if(staging)gl.deleteTexture(staging);
    texture=staging=source=null;
    for(const {canvas} of pages)canvas.width=canvas.height=0;
    pages=[];
  }
  return {begin,place,flush,dispose};
}
