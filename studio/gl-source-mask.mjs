import {invert,mul,unit} from './geometry.mjs';

// Source masks are stored in the same premultiplied atlas as the paint.
export const sourceCoverage=`
#ifdef SOURCE_MASK
uniform sampler2D maskAtlas;
flat in highp float sourceMode;
flat in highp vec4 maskRegion;
in highp vec2 maskCoord;
float sourceCoverage(){
  if(sourceMode==0.)return 1.;
  float alpha=texture(maskAtlas,maskCoord).a;
  bvec2 inside=bvec2(all(greaterThanEqual(maskCoord,maskRegion.xy)),all(lessThan(maskCoord,maskRegion.zw)));
  float coverage=all(inside)?alpha:0.;
  return sourceMode<0. ? 1.-coverage : coverage;
}
#else
float sourceCoverage(){return 1.;}
#endif
`;

function mapToAtlas(layer){
  const [u,v]=layer.uv[0],[r,t]=layer.uv[2],[x,y]=layer.positions[0],[x1,y1]=layer.positions[2];
  const a=(r-u)/(x1-x),d=(t-v)/(y1-y);
  return [a,0,0,d,u-a*x,v-d*y];
}

export function sourceMaskUniforms(gl,program,capacity,textures){
  const uniform=k=>gl.getUniformLocation(program,k);
  const regions=uniform('maskRegions[0]'),axes=uniform('maskAxes[0]');
  const data=new Float32Array(6*capacity),bounds=new Float32Array(4*capacity);
  const sampler=uniform('maskAtlas'),maps=new Map();
  return (tiles,width,height)=>{
    // Sampling is shared by page. Each instance retains its own sub-rectangle,
    // inverse flag and world-to-texture transform, including empty resources.
    const page=tiles.find(t=>t.rule.stencil?.page!=null)?.rule.stencil.page;
    gl.uniform1i(sampler,page===undefined?2:0);
    if(page===undefined){
      if(tiles.some(t=>t.rule.stencil)){
        bounds.fill(0);gl.uniform4fv(regions,bounds,0,tiles.length*4);
      }
      return;
    }
    gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D,textures[page]);
    const pixels=[width/2,0,0,-height/2,width/2,height/2];
    for(const [i,{rule,viewport,maskTransform=unit}] of tiles.entries()){
      const layer=rule.stencil;
      if(layer?.page==null){bounds.fill(0,4*i,4*i+4);continue;}
      bounds.set(layer.uv[0],4*i);bounds.set(layer.uv[2],4*i+2);
      if(!maps.has(layer))maps.set(layer,mapToAtlas(layer));
      const atlas=maps.get(layer),view=mul(viewport,maskTransform);
      // A collapsed projection has no drawable area until the next non-singular frame.
      if(Math.abs(view[0]*view[3]-view[1]*view[2])<1e-9){data.fill(0,6*i,6*i+6);continue;}
      const [a,b,c,d,e,f]=mul(atlas,mul(invert(view),pixels));
      data.set([a,c,e,b,d,f],6*i);
    }
    gl.uniform4fv(regions,bounds,0,4*tiles.length);
    gl.uniform3fv(axes,data,0,6*tiles.length);
  };
}
