// 拖动时两幅图取相同的深度缓冲。停住后右侧换成可导出的贝塞尔画稿。
import {lamp,surfaceBuffers} from '../采样/clay.mjs'
import {displayMesh} from '../肢体/exchange.mjs'
import {tones} from './vector.mjs'

const head='#version 300 es\nprecision highp float;\n'
const vertex=`
layout(location=0) in vec3 position;
layout(location=1) in vec3 normal;
layout(location=2) in vec2 material;
uniform mat3 view;
uniform vec4 box;
out vec3 dir;
flat out vec2 paint;
void main(){
  vec3 p=view*position;
  gl_Position=vec4(((p.xy-box.xy)/box.zw-.5)*vec2(2.,-2.),-p.z/1700.,1.);
  dir=view*normal;
  paint=material;
}`
const shade=`
in vec3 dir;
flat in vec2 paint;
out vec4 pixel;
void main(){
  vec3 n=normalize(dir);
  if(n.z<0.)n=-n;
  float light=dot(n,normalize(vec3(${lamp.direction.join(',')})));
  float rim=1.-n.z;
  float tone=clamp(${lamp.ambient}+${lamp.diffuse}*light,0.,1.);
  pixel=vec4((gl_FrontFacing?paint.y:paint.x)/255.,tone,rim*rim,gl_FragCoord.z);
}`
const screen=`
out vec2 uv;
void main(){
  uv=vec2(gl_VertexID==1?2.:0.,gl_VertexID==2?2.:0.);
  gl_Position=vec4(2.*uv-1.,0.,1.);
}`
const outline=`
in vec2 uv;
uniform sampler2D bufferMap;
uniform vec3 colors[40];
uniform vec3 inks[40];
uniform float weight;
out vec4 pixel;
void main(){
  vec2 p=vec2(fract(uv.x*2.),uv.y);
  vec4 info=texture(bufferMap,p);
  int color=int(round(info.r*255.));
  if(color==0)discard;
  vec3 base=colors[color];
  vec2 one=weight/vec2(textureSize(bufferMap,0));
  const vec2 axis[4]=vec2[4](vec2(1,0),vec2(0,1),vec2(-1,0),vec2(0,-1));
  if(uv.x<.5){
    float occlusion=0.;
    for(int i=0;i<4;i++){
      vec4 b=texture(bufferMap,p+axis[i]*one*2.);
      float ledge=smoothstep(.003,.023,info.a-b.a);
      if(b.r>0.)occlusion+=ledge*.067+step(.002,abs(info.r-b.r))*.017;
    }
    vec3 clay=mix(vec3(.39,.43,.54),vec3(.995,.938,.84),info.g);
    vec3 tint=mix(vec3(1.),base,.64);
    if(color==2||color==13||color==14)tint=vec3(1.);
    pixel=vec4(clay*tint+${lamp.rim}*info.b-occlusion,1.);
    return;
  }
  for(int i=0;i<4;i++){
    vec4 b=texture(bufferMap,p+axis[i]*one);
    int c=int(round(b.r*255.));
    if(c==0){base=vec3(.40,.265,.29);break;}
    if(c!=color)base=inks[max(c,color)];
    else if(abs(b.a-info.a)>.010)base=mix(base,inks[color],.76);
  }
  pixel=vec4(base,1.);
}`

function program(gl,vs,fs){
  const p=gl.createProgram()
  function shader(type,body){
    const s=gl.createShader(type)
    gl.shaderSource(s,head+body)
    gl.compileShader(s)
    if(!gl.getShaderParameter(s,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(s))
    gl.attachShader(p,s)
    gl.deleteShader(s)
  }
  shader(gl.VERTEX_SHADER,vs)
  shader(gl.FRAGMENT_SHADER,fs)
  gl.linkProgram(p)
  if(!gl.getProgramParameter(p,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(p))
  return {use:()=>gl.useProgram(p),uniform:name=>gl.getUniformLocation(p,name)}
}
function triangleData(parts){
  const {xyz,dir,tri}=surfaceBuffers(displayMesh({skin:parts,shoe:[]}))
  const data=new Float32Array(tri.length*8)
  let vi=0,j=0
  for(const m of parts)for(const [i,f] of m.faces.entries()){
    const tone=m.colors?.[i]??m.color
    for(let v=0;v<3*(f.length-2);v++){
      const k=3*tri[vi++]
      data[j++]=xyz[k];data[j++]=xyz[k+1];data[j++]=xyz[k+2]
      data[j++]=dir[k];data[j++]=dir[k+1];data[j++]=dir[k+2]
      data[j++]=tone;data[j++]=m.backColors?.[i]??(m.blankBack||tone)
    }
  }
  return data
}
function palette(index){
  const values=new Float32Array(40*3)
  for(const [k,paint] of Object.entries(tones)){
    const hex=paint[index]??paint[0]
    values.set(hex.slice(1).match(/../g).map(v=>parseInt(v,16)/255),+k*3)
  }
  return values
}

export function preview(canvas){
  const gl=canvas.getContext('webgl2',{alpha:true,preserveDrawingBuffer:true,antialias:false})
  if(!gl)return null
  const mesh=program(gl,vertex,shade),screenPass=program(gl,screen,outline)
  const fbo=gl.createFramebuffer(),texture=gl.createTexture(),depth=gl.createRenderbuffer()
  gl.bindTexture(gl.TEXTURE_2D,texture)
  for(const axis of [gl.TEXTURE_WRAP_S,gl.TEXTURE_WRAP_T])gl.texParameteri(gl.TEXTURE_2D,axis,gl.CLAMP_TO_EDGE)
  for(const prop of [gl.TEXTURE_MAG_FILTER,gl.TEXTURE_MIN_FILTER])gl.texParameteri(gl.TEXTURE_2D,prop,gl.NEAREST)
  gl.bindRenderbuffer(gl.RENDERBUFFER,depth)
  gl.bindFramebuffer(gl.FRAMEBUFFER,fbo)
  gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,texture,0)
  gl.framebufferRenderbuffer(gl.FRAMEBUFFER,gl.DEPTH_ATTACHMENT,gl.RENDERBUFFER,depth)
  gl.bindBuffer(gl.ARRAY_BUFFER,gl.createBuffer())
  for(const [i,size,offset] of [[0,3,0],[1,3,12],[2,2,24]]){
    gl.enableVertexAttribArray(i)
    gl.vertexAttribPointer(i,size,gl.FLOAT,false,32,offset)
  }
  screenPass.use()
  gl.uniform3fv(screenPass.uniform('colors'),palette(0))
  gl.uniform3fv(screenPass.uniform('inks'),palette(1))
  let count=0
  function install(parts){
    const data=triangleData(parts)
    gl.bufferData(gl.ARRAY_BUFFER,data,gl.DYNAMIC_DRAW)
    count=data.length/8
  }
  function draw(rotation,box){
    const dpr=Math.min(2.5,Math.max(2,devicePixelRatio))
    const w=Math.max(1,Math.round(canvas.clientWidth*dpr*.5)),h=Math.max(1,Math.round(canvas.clientHeight*dpr))
    if(canvas.width!==2*w||canvas.height!==h){
      canvas.width=w*2;canvas.height=h
      gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA8,w,h,0,gl.RGBA,gl.UNSIGNED_BYTE,null)
      gl.renderbufferStorage(gl.RENDERBUFFER,gl.DEPTH_COMPONENT24,w,h)
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER,fbo)
    gl.viewport(0,0,w,h)
    gl.enable(gl.DEPTH_TEST)
    gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT)
    mesh.use()
    gl.uniformMatrix3fv(mesh.uniform('view'),false,rotation)
    gl.uniform4fv(mesh.uniform('box'),box)
    gl.drawArrays(gl.TRIANGLES,0,count)
    gl.bindFramebuffer(gl.FRAMEBUFFER,null)
    gl.viewport(0,0,2*w,h)
    gl.disable(gl.DEPTH_TEST)
    gl.clear(gl.COLOR_BUFFER_BIT)
    screenPass.use()
    gl.uniform1f(screenPass.uniform('weight'),Math.max(1,1.02*w/box[2]))
    gl.drawArrays(gl.TRIANGLES,0,3)
  }
  return {install,draw}
}
