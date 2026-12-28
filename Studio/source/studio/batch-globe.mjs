import {textureBytes} from './atlas-layout.mjs';
import {lidProgress} from './eyelids.mjs';

// Keep the author's interleaved eye layers in place. One static slice per
// paint and aperture, two RGBA cells per actor and paint for the motion.
const dataUnit=4;
const motionWidth=2;
function texturePlan(layers,level){
  const edge=1<<level;
  const size=key=>Math.ceil(Math.max(...layers.map(l=>l[key]))/edge)*edge+2*edge;
  const depth=layers.length+layers.filter(l=>l.globe.gate).length;
  const stride=Math.max(layers.length*motionWidth,...layers.map(l=>l.globe.columns.length+1));
  return {edge,width:size('width'),height:size('height'),depth,stride};
}

export function canShareEyes(gl,layers,level){
  if(!layers.length||!layers.every(l=>l.globe))return false;
  const {width,height,depth,stride}=texturePlan(layers,level);
  return Math.max(width,height,stride)<=gl.getParameter(gl.MAX_TEXTURE_SIZE)&&
    depth<=gl.getParameter(gl.MAX_ARRAY_TEXTURE_LAYERS);
}

function gateImage({grid,gate}){
  const {x,y,w,h,step}=grid,tile=document.createElement('canvas');
  tile.width=w;tile.height=h;
  const ctx=tile.getContext('2d');
  ctx.setTransform(1/step,0,0,1/step,-x/step,-y/step);
  ctx.fill(gate);
  return tile;
}

function createMaterials(gl,program,layers,configure,level){
  const {width,height,depth,edge,stride}=texturePlan(layers,level);
  const target=gl.TEXTURE_2D_ARRAY;
  const materials=gl.createTexture(),settings=gl.createTexture();
  gl.uniform1i(gl.getUniformLocation(program,'overlay'),1);
  gl.uniform1i(gl.getUniformLocation(program,'eyeTable'),dataUnit);
  gl.uniform1i(gl.getUniformLocation(program,'eyeCount'),layers.length);
  gl.activeTexture(gl.TEXTURE1);gl.bindTexture(target,materials);
  gl.texStorage3D(target,level+1,gl.RGBA8,width,height,depth);
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL,true);
  configure(target);
  const headers=new Float32Array(stride*layers.length*4),slots=new Map();
  let next=layers.length;
  function upload(i,tile){
    gl.texSubImage3D(target,0,edge,edge,i,tile.width,tile.height,1,gl.RGBA,gl.UNSIGNED_BYTE,tile);
  }
  for(const [i,layer] of layers.entries()){
    const {tile,grid,columns,gate,spacing=1}=layer.globe;
    const {x,y,w,h,step}=grid;
    upload(i,tile);
    const mask=gate?next++:-1;
    if(gate)upload(mask,gateImage(layer.globe));
    const uv=[[0,0],[w,0],[w,h],[0,h]].map(([u,v])=>[-(i+1+(edge+u)/width),(edge+v)/height]);
    slots.set(layer,{i,uv,step});
    const start=i*stride*4,toY=v=>(v-y)/step+edge;
    headers.set([(columns[0][0]-x)/step+edge,step/spacing,columns.length,mask],start);
    for(const [j,[,a,b,c]] of columns.entries())headers.set([toY(a),toY(b),toY(c),0],start+4*(j+1));
  }
  if(level)gl.generateMipmap(target);
  const baseBytes=textureBytes({width,height},level)*depth;
  return {materials,settings,baseBytes,stride,headers,slots,width,height};
}

export function globeSheet(gl,program,layers,configure,level){
  const maxRows=gl.getParameter(gl.MAX_TEXTURE_SIZE),table=gl.TEXTURE_2D;
  const rowWidth=layers.length*motionWidth;
  let sheet,motion,actors=0,rows,prior,first,last;
  function dispose(){
    if(!sheet)return;
    gl.deleteTexture(sheet.materials);gl.deleteTexture(sheet.settings);
    sheet=motion=prior=null;actors=0;
  }
  function begin(count){
    first=count;last=0;
    if(actors===count)return;
    if(!count)return dispose();
    rows=layers.length+count;
    if(rows>maxRows)throw Error('眼睑控制表超出纹理尺寸');
    sheet??=createMaterials(gl,program,layers,configure,level);
    const {settings,stride,headers}=sheet;
    motion=new Float32Array(rowWidth*count*4);
    prior=[];
    gl.activeTexture(gl.TEXTURE0+dataUnit);gl.bindTexture(table,settings);
    gl.texParameteri(table,gl.TEXTURE_MIN_FILTER,gl.NEAREST);
    gl.texParameteri(table,gl.TEXTURE_MAG_FILTER,gl.NEAREST);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL,false);
    gl.texImage2D(table,0,gl.RGBA32F,stride,rows,0,gl.RGBA,gl.FLOAT,null);
    gl.texSubImage2D(table,0,0,0,stride,layers.length,gl.RGBA,gl.FLOAT,headers);
    gl.activeTexture(gl.TEXTURE0);
    actors=count;
  }
  function place(index,layer,eye){
    const {width,height,slots}=sheet;
    const {i,uv,step}=slots.get(layer),key=index*layers.length+i;
    const previous=prior[key];
    if(previous?.eye===eye&&previous.revision===eye.revision)return uv;
    if(previous){previous.eye=eye;previous.revision=eye.revision;}
    else prior[key]={eye,revision:eye.revision};
    first=Math.min(first,index);last=Math.max(last,index+1);
    const {upperProgress,lowerProgress,pad}=lidProgress(eye.blink,layer.globe.padding);
    const pos=key*motionWidth*4;
    if(layer.globe.gate){motion[pos]=eye.dx/(step*width);motion[pos+1]=eye.dy/(step*height);}
    motion[pos+2]=upperProgress;motion[pos+3]=lowerProgress;
    motion[pos+4]=pad/step;motion[pos+5]=eye.blink;
    return uv;
  }
  function flush(){
    if(!sheet)return {bytes:0,textures:0,upload:0};
    const count=Math.max(0,last-first);
    if(count){
      gl.activeTexture(gl.TEXTURE0+dataUnit);gl.bindTexture(table,sheet.settings);
      gl.texSubImage2D(table,0,0,layers.length+first,rowWidth,count,gl.RGBA,gl.FLOAT,motion,first*rowWidth*4);
      gl.activeTexture(gl.TEXTURE0);
    }
    return {bytes:sheet.baseBytes+sheet.stride*rows*16,textures:2,upload:count*rowWidth*16};
  }
  return {begin,place,flush,dispose};
}

// The integer part of the negative U coordinate selects a paint. The two
// window edges interpolate the same evenly spaced columns as the SVG path.
export const globeShader=`
uniform highp sampler2D eyeTable;
uniform int eyeCount;
vec2 lidEdges(int layer,int column,vec2 progress,float pad){
  vec3 y=texelFetch(eyeTable,ivec2(column+1,layer),0).xyz;
  vec2 edge=mix(y.xy,y.zz,progress)+vec2(-pad,pad);
  return vec2(min(edge.x,edge.y),edge.y);
}
vec4 globeColor(vec2 point,vec2 dx,vec2 dy,int actor){
  int layer=int(-point.x)-1;
  vec2 st=vec2(fract(-point.x),point.y);
  dx.x=-dx.x;dy.x=-dy.x;
  vec4 header=texelFetch(eyeTable,ivec2(0,layer),0);
  vec4 move=texelFetch(eyeTable,ivec2(2*layer,eyeCount+actor),0);
  vec2 motion=texelFetch(eyeTable,ivec2(2*layer+1,eyeCount+actor),0).xy;
  if(motion.y>=1.)return vec4(0.);
  float cover=1.;
  if(motion.y>0.){
    vec2 p=st*vec2(textureSize(overlay,0).xy);
    float x=(p.x-header.x)*header.y;
    int j=clamp(int(floor(x)),0,int(header.z)-2);
    vec2 a=lidEdges(layer,j,move.zw,motion.x);
    vec2 b=lidEdges(layer,j+1,move.zw,motion.x);
    vec2 d=p.y-mix(a,b,clamp(x-float(j),0.,1.));
    vec2 area=clamp(.5+d/max(fwidth(d),vec2(1.)),0.,1.);
    cover=clamp(area.x-area.y,0.,1.)*step(0.,x)*step(x,header.z-1.);
  }
  if(header.w>=0. && any(notEqual(move.xy,vec2(0.))))
    cover*=textureGrad(overlay,vec3(st,header.w),dx,dy).a;
  return textureGrad(overlay,vec3(st-move.xy,float(layer)),dx,dy)*cover;
}
`;
