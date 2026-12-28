import {batchGeometry} from './batch-geometry.mjs';
import {partLayers} from './gl-part-layers.mjs';
import {partPasses} from './batch-part-passes.mjs';
import {linkProgram} from './gl-program.mjs';
import {materialShader} from './gl-material.mjs';
import {neutralColor} from './material-sampler.mjs';
import {canShareEyes,globeSheet,globeShader} from './batch-globe.mjs';
import {overlaySheet} from './batch-overlay.mjs';
import {maxMip} from './batch-atlas.mjs';
import {solidInteriors,maxTapSpan} from './batch-solid.mjs';

// Each vertex carries a source UV, an actor viewport and linear-colour coefficients.
// The atlas and framebuffer both use premultiplied alpha. Only the colour filter unpremultiplies.
const vertex=`#version 300 es
layout(location=0) in vec3 point;
layout(location=1) in vec3 coord;
#ifdef EYES
flat out float sliceIndex;
#endif
layout(location=2) in vec4 bounds;
#ifdef TINT
layout(location=3) in vec3 tint;
layout(location=4) in vec3 offset;
#endif
#ifdef TWO_TONE
layout(location=5) in vec3 ramp;
layout(location=6) in vec3 dark;
flat out vec3 rangeRGB;
flat out vec3 blackRGB;
#endif
uniform vec2 view;
centroid out vec2 uv;
#ifdef FILTER_MIP
out vec2 unshifted;
#endif
flat out vec4 clip;
flat out float alpha;
#ifdef TINT
flat out vec3 color;
flat out vec3 shift;
#endif
void main(){
  gl_Position=vec4(point.xy/view*vec2(2.,-2.)+vec2(-1.,1.),0.,1.);
  // Derivatives use pixel centres. Sample locations stay inside thin covered triangles.
#ifdef FILTER_MIP
  unshifted=coord.xy;
#endif
#ifdef EYES
  sliceIndex=coord.z;
#endif
  uv=coord.xy; clip=bounds; alpha=point.z;
#ifdef TWO_TONE
  rangeRGB=ramp;blackRGB=dark;
#endif
#ifdef TINT
  color=tint; shift=offset;
#endif
}`;
const fragment=`#version 300 es
precision highp float;
uniform sampler2D sheet;
#ifdef EYES
uniform highp sampler2DArray overlay;
flat in float sliceIndex;
#ifdef SHARED_EYES
${globeShader}
#endif
#endif
#ifdef SOLID_FILL
uniform vec4 solidBounds;
uniform vec3 solidColor;
#endif
centroid in vec2 uv;
#ifdef FILTER_MIP
in vec2 unshifted;
#endif
flat in vec4 clip;
flat in float alpha;
out vec4 result;
#ifdef TWO_TONE
flat in vec3 rangeRGB;
flat in vec3 blackRGB;
#endif
#ifdef TINT
flat in vec3 color;
flat in vec3 shift;
${materialShader}
#endif
// Pair each rotated grid with its mirror so diagonal edges have the same
// coverage in either direction. The outer radius and the fade to one tap
// stay within the eight transparent texels at adjacent atlas boundaries.
vec4 paintSample(){
#ifdef FILTER_MIP
  vec2 dx=dFdx(unshifted),dy=dFdy(unshifted);
#ifdef SHARED_EYES
  if(uv.x<0.)return globeColor(uv,dx*.5,dy*.5,int(sliceIndex));
#elif defined(EYES)
  if(uv.x<0.)return textureGrad(overlay,vec3(abs(uv),sliceIndex),dx*.5,dy*.5);
#endif
#ifdef SOLID_FILL
  if(all(lessThan(abs(uv-solidBounds.xy),solidBounds.zw)))return vec4(solidColor,1.);
#endif
  vec2 size=vec2(textureSize(sheet,0));
  float span=max(length(size*dx),length(size*dy));
  float small=smoothstep(1.8,2.6,span);
  const float lastTap=${maxTapSpan}.;
  float scale=mix(.5,1./3.,small*(1.-smoothstep(lastTap,16.,span)));
  // All taps have identical isotropic derivatives. Compute their LOD once.
  float lod=log2(max(1.,span*scale));
  if(span<=1.8||span>=lastTap)return textureLod(sheet,uv,lod);
  float w=small*(1.-smoothstep(8.,lastTap,span));
  vec2 a=w*(.125*dx+.375*dy),b=w*(.375*dx-.125*dy);
  vec2 c=w*(.125*dx-.375*dy),d=w*(.375*dx+.125*dy);
  return .125*(textureLod(sheet,uv-a,lod)+textureLod(sheet,uv+a,lod)
             +textureLod(sheet,uv-b,lod)+textureLod(sheet,uv+b,lod)
             +textureLod(sheet,uv-c,lod)+textureLod(sheet,uv+c,lod)
             +textureLod(sheet,uv-d,lod)+textureLod(sheet,uv+d,lod));
#else
#ifdef SHARED_EYES
  if(uv.x<0.)return globeColor(uv,dFdx(uv),dFdy(uv),int(sliceIndex));
#elif defined(EYES)
  if(uv.x<0.)return texture(overlay,vec3(abs(uv),sliceIndex));
#endif
  return texture(sheet,uv);
#endif
}
void main(){
  vec2 p=gl_FragCoord.xy;
  // Half-open actor bounds. Keep implicit texture derivatives defined across the edge.
  vec2 inside=step(clip.xy,p)-step(clip.zw,p);
  vec4 tex=paintSample();
#ifdef TWO_TONE
  tex=slotColor(tex,rangeRGB,blackRGB);
#endif
#ifdef TINT
  tex=materialColor(tex,color,shift);
#endif
  result=tex*(inside.x*inside.y*alpha);
}`;
function textureSampling(gl,target,sampling,level){
  const filter=sampling==='nearest'?gl.NEAREST:gl.LINEAR;
  gl.texParameteri(target,gl.TEXTURE_MAG_FILTER,filter);
  gl.texParameteri(target,gl.TEXTURE_MIN_FILTER,level?gl.LINEAR_MIPMAP_LINEAR:filter);
  gl.texParameteri(target,gl.TEXTURE_MAX_LEVEL,level);
  for(const axis of [gl.TEXTURE_WRAP_S,gl.TEXTURE_WRAP_T])gl.texParameteri(target,axis,gl.CLAMP_TO_EDGE);
}

function uploadTexture(gl,page,configure,level){
  const texture=gl.createTexture(),target=gl.TEXTURE_2D;
  gl.bindTexture(target,texture);
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL,true);
  gl.texImage2D(target,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,page);
  configure(target);
  if(level)gl.generateMipmap(target);
  return texture;
}

export function webglBatch(gl,atlas,sampling){
  const level=sampling==='mipmap'?maxMip:0;
  const configure=target=>textureSampling(gl,target,sampling,level);
  const upload=page=>uploadTexture(gl,page,configure,level);
  const staticBytes=level?atlas.bytes:atlas.pages.reduce((n,p)=>n+4*p.width*p.height,0);
  const {tinted=true,twoTone}=atlas,dynamic=atlas.layers.filter(l=>l.create);
  const fills=level&&solidInteriors(atlas,level);
  const shared=canShareEyes(gl,dynamic,level);
  const flags=(shared?'#define SHARED_EYES\n':'')+(fills?'#define SOLID_FILL\n':'')+(level?'#define FILTER_MIP\n':'')+(twoTone?'#define TWO_TONE\n':'')+(tinted?'#define TINT\n':'')+(dynamic.length?'#define EYES\n':'');
  const program=linkProgram(gl,vertex,fragment,flags),textures=atlas.pages.map(upload);
  // Models containing only animated eye layers still need a complete 2D sampler.
  if(!textures.length)textures.push(upload(new ImageData(1,1)));
  const view=gl.getUniformLocation(program,'view');
  gl.useProgram(program);
  const bounds=fills&&gl.getUniformLocation(program,'solidBounds'),solid=fills&&gl.getUniformLocation(program,'solidColor');
  let fillPage=-1;
  function applyFill(page){
    if(page===fillPage)return;
    const fill=fills[page];
    if(fill){
      gl.uniform4fv(bounds,fill.bounds);gl.uniform3fv(solid,fill.color);
    }else gl.uniform4f(bounds,0,0,0,0);
    fillPage=page;
  }
  const geometry=batchGeometry(gl,atlas);
  gl.enable(gl.BLEND);gl.blendFunc(gl.ONE,gl.ONE_MINUS_SRC_ALPHA);
  const parts=atlas.parts?partLayers(gl,program,atlas.edges,atlas.stencils?.some(l=>!l.polygon)?textures:null,atlas.groupTint):null;
  const sheet=shared?globeSheet:overlaySheet;
  const overlays=dynamic.length?sheet(gl,program,dynamic,configure,level):null;
  const batches=[];
  function begin(count,extra){
    batches.length=0;
    passes?.reset();overlays?.begin(count);
    geometry.begin(count,extra);
  }
  function draw(index,layer,m,points,clip,tint,alpha,eye,slot=neutralColor){
    const {indices}=layer,uv=eye?overlays.place(index,layer,eye):layer.uv;
    const page=eye?(batches.at(-1)?.page??0):layer.page;
    if(!indices||alpha<=0)return;
    if(batches.at(-1)?.page!==page)batches.push({page,first:geometry.indexCount});
    geometry.draw(index,layer,m,points,uv,clip,tint,tint[6]*alpha*slot[6],slot);
  }
  const open=clips=>batches.push({begin:true,clips,first:geometry.indexCount});
  const close=(rule,tiles)=>batches.push({rule,tiles,first:geometry.indexCount});
  const multi=textures.length>1;
  const passes=parts||multi?partPasses({draw,open,close},parts?.capacity??Infinity,multi):null;
  function finish(){
    passes?.flush();
    const extra=overlays?.flush();
    const w=gl.drawingBufferWidth,h=gl.drawingBufferHeight;
    gl.viewport(0,0,w,h);gl.uniform2f(view,w,h);
    gl.clear(gl.COLOR_BUFFER_BIT);
    parts?.prepare(w,h);
    const stats=geometry.upload(),cursor=geometry.indexCount;
    let drawCalls=0;
    batches.forEach(({page,first,begin,clips,rule,tiles},i)=>{
      if(begin)return parts.open(clips);
      drawCalls++;
      if(rule)return parts.close(rule,tiles);
      gl.bindTexture(gl.TEXTURE_2D,textures[page]);
      if(fills)applyFill(page);
      geometry.drawRange(first,(batches[i+1]?.first??cursor)-first);
    });
    batches.length=0;
    const offscreen=parts?.stats();
    return {...stats,drawCalls,...(extra?{sharedEyes:shared,eyeUploadBytes:extra.upload}:{}),
      textureBytes:staticBytes+(atlas.pages.length?0:4)+(extra?.bytes??0)+(offscreen?.bytes??0),textures:textures.length+(extra?.textures??0)+(offscreen?.textures??0)};
  }
  function dispose(){
    batches.length=0;passes?.reset();geometry.dispose();
    for(const texture of textures)gl.deleteTexture(texture);
    overlays?.dispose();parts?.dispose();
    gl.deleteProgram(program);
  }
  if(gl.getError()!==gl.NO_ERROR){dispose();throw Error('WebGL 上传失败，请检查纹理内存');}
  return {begin,open:passes?.open,close:passes?.close,draw:passes?.draw??draw,finish,dispose};
}
