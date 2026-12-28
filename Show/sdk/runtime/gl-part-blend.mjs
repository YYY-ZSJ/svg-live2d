import {materialShader} from './gl-material.mjs';
import {sourceCoverage} from './gl-source-mask.mjs';
import {polygonCoverage} from './gl-part-mask.mjs';
import {colorModes,alphaModes} from './part-blend.mjs';

const modes=[...Object.keys(colorModes),'plus-lighter'],coverage=Object.keys(alphaModes);
export const colorIndex=mode=>modes.indexOf(mode??'normal');
export const alphaIndex=mode=>coverage.indexOf(mode??'over');

export const vertex=`#version 300 es
uniform vec4 regions[TILE_COUNT];
uniform vec3 factors[TILE_COUNT];
flat out float opacity;
#ifdef GROUP_TINT
uniform mat4x3 groupColors[TILE_COUNT];
flat out highp mat4x3 tone;
#endif
#ifdef SOURCE_MASK
uniform vec3 maskAxes[2*TILE_COUNT];
uniform vec4 maskRegions[TILE_COUNT];
flat out highp vec4 maskRegion;
flat out highp float sourceMode;
out highp vec2 maskCoord;
#endif
#ifdef EDGE_COUNT
flat out highp int tile;
flat out highp int edgeCount;
#endif
void main(){
  vec4 rect=regions[gl_InstanceID];
  opacity=factors[gl_InstanceID].x;
#ifdef GROUP_TINT
  tone=groupColors[gl_InstanceID];
#endif
#ifdef EDGE_COUNT
  tile=gl_InstanceID;
  edgeCount=int(factors[gl_InstanceID].y);
#endif
  vec2 p=vec2(float(gl_VertexID & 1),float(gl_VertexID >> 1));
  gl_Position=vec4(mix(rect.xy,rect.zw,p),0.,1.);
#ifdef SOURCE_MASK
  maskRegion=maskRegions[gl_InstanceID];
  sourceMode=factors[gl_InstanceID].z;
  vec3 at=gl_Position.xyw;
  maskCoord=vec2(dot(maskAxes[gl_InstanceID*2],at),dot(maskAxes[gl_InstanceID*2+1],at));
#endif
}`;

// W3C separable and non-separable color blends operate on straight sRGB.
// Each contribution is weighted by the pixel coverage it actually occupies.
export const fragment=`#version 300 es
precision highp float;
uniform sampler2D sourceImage;
uniform sampler2D destImage;
uniform int mode;
uniform int coverageMode;
flat in float opacity;
#ifdef GROUP_TINT
flat in highp mat4x3 tone;
${materialShader}
#endif
out vec4 result;
${polygonCoverage}
${sourceCoverage}
float lum(vec3 c){return dot(c,vec3(.30,.59,.11));}
float low(vec3 c){return min(c.r,min(c.g,c.b));}
float high(vec3 c){return max(c.r,max(c.g,c.b));}
vec3 setLum(vec3 c,float l){
  c+=l-lum(c);
  float n=low(c),x=high(c);
  if(n<0.)c=l+(c-l)*l/(l-n);
  if(x>1.)c=l+(c-l)*(1.-l)/(x-l);
  return c;
}
vec3 setSat(vec3 c,float s){
  float n=low(c),x=high(c);
  return x==n?vec3(0.):(c-n)*s/(x-n);
}
vec3 hardLight(vec3 s,vec3 d){
  return mix(2.*s*d,1.-2.*(1.-s)*(1.-d),greaterThan(s,vec3(.5)));
}
float dodge(float s,float d){
  if(d<=0.)return 0.;
  return s>=1.?1.:min(1.,d/(1.-s));
}
vec3 vivid(vec3 s,vec3 d){return vec3(dodge(s.r,d.r),dodge(s.g,d.g),dodge(s.b,d.b));}
vec3 softLight(vec3 s,vec3 d){
  vec3 r=mix(((16.*d-12.)*d+4.)*d,sqrt(d),greaterThan(d,vec3(.25)));
  return d+(2.*s-1.)*mix(d*(1.-d),r-d,greaterThan(s,vec3(.5)));
}
vec3 blend(vec3 s,vec3 d){
  switch(mode){
    case ${colorIndex('multiply')}:return s*d;
    case ${colorIndex('screen')}:return s+d-s*d;
    case ${colorIndex('darken')}:return min(s,d);
    case ${colorIndex('lighten')}:return max(s,d);
    case ${colorIndex('difference')}:return abs(s-d);
    case ${colorIndex('exclusion')}:return s+d-2.*s*d;
    case ${colorIndex('overlay')}:return hardLight(d,s);
    case ${colorIndex('hard-light')}:return hardLight(s,d);
    case ${colorIndex('soft-light')}:return softLight(s,d);
    case ${colorIndex('color-dodge')}:return vivid(s,d);
    case ${colorIndex('color-burn')}:return 1.-vivid(1.-s,1.-d);
    case ${colorIndex('add')}:return min(vec3(1.),s+d);
    case ${colorIndex('add-glow')}:return s+d;
    case ${colorIndex('linear-burn')}:return max(vec3(0.),s+d-1.);
    case ${colorIndex('linear-light')}:return clamp(2.*s+d-1.,0.,1.);
    case ${colorIndex('hue')}:return setLum(setSat(s,high(d)-low(d)),lum(d));
    case ${colorIndex('color')}:return setLum(s,lum(d));
    case ${colorIndex('saturation')}:return setLum(setSat(d,high(s)-low(s)),lum(d));
    case ${colorIndex('luminosity')}:return setLum(d,lum(s));
    default:return s;
  }
}
void main(){
  ivec2 pixel=ivec2(gl_FragCoord.xy);
  vec4 S=texelFetch(sourceImage,pixel,0)*(opacity*coverage()*sourceCoverage());
#ifdef GROUP_TINT
  S=materialColor(slotColor(S,tone[0],tone[1]),tone[2],tone[3]);
#endif
  if(mode==${colorIndex('normal')}&&coverageMode==${alphaIndex('over')}){result=S;return;}
  vec4 D=texelFetch(destImage,pixel,0);
  if(mode==${colorIndex('plus-lighter')}){result=min(vec4(1.),S+D);return;}
  if(coverageMode==${alphaIndex('out')}){result=D*(1.-S.a);return;}
  vec3 s=S.a>0.?S.rgb/S.a:vec3(0.);
  vec3 d=D.a>0.?D.rgb/D.a:vec3(0.);
  float joint=S.a*D.a;
  if(coverageMode==${alphaIndex('conjoint')})joint=min(S.a,D.a);
  if(coverageMode==${alphaIndex('disjoint')})joint=max(0.,S.a+D.a-1.);
  float left=coverageMode==${alphaIndex('atop')}?0.:S.a-joint;
  float a=left+D.a;
  vec3 rgb=s*left+d*(D.a-joint)+blend(s,d)*joint;
  result=vec4(min(vec3(a),rgb),a);
}`;
