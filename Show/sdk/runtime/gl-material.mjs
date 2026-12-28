import {neutralColor} from './material-sampler.mjs';

// Match the SVG filter sequence on a premultiplied texture or an isolated group.
export const materialShader=`
vec4 slotColor(vec4 tex,vec3 rangeRGB,vec3 blackRGB){
  return vec4(tex.rgb*rangeRGB+tex.a*blackRGB,tex.a);
}
vec3 linearize(vec3 v){
  return mix(v/12.92,pow((v+.055)/1.055,vec3(2.4)),greaterThan(v,vec3(.04045)));
}
vec3 encode(vec3 v){
  return mix(v*12.92,1.055*pow(v,vec3(1./2.4))-.055,greaterThan(v,vec3(.0031308)));
}
vec4 materialColor(vec4 tex,vec3 scaleRGB,vec3 shift){
  if(tex.a>0. && (any(notEqual(scaleRGB,vec3(1.))) || any(notEqual(shift,vec3(0.))))){
    vec3 rgb=clamp(linearize(tex.rgb/tex.a)*scaleRGB+shift,0.,1.);
    tex.rgb=encode(rgb)*tex.a;
  }
  return tex;
}`;

// One mat4x3 per actor. Columns carry the slot's sRGB range and black point,
// then the material's linear RGB multiplier and offset. Alpha uses the layer opacity.
export function groupColors(gl,program,capacity){
  const target=gl.getUniformLocation(program,'groupColors[0]');
  const data=new Float32Array(capacity*12);
  return tiles=>{
    for(let i=0;i<tiles.length;i++){
      const tint=tiles[i].tint,slot=tint?.slot??neutralColor,color=tint?.color??neutralColor;
      for(let j=0;j<6;j++){
        data[i*12+j]=slot[j];
        data[i*12+6+j]=color[j];
      }
    }
    gl.uniformMatrix4x3fv(target,false,data,0,tiles.length*12);
  };
}