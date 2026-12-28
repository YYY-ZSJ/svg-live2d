import {groupColors} from './gl-material.mjs';
import {sourceMaskUniforms} from './gl-source-mask.mjs';
import {polygonUniforms} from './gl-part-mask.mjs';
import {linkProgram} from './gl-program.mjs';
import {vertex,fragment,colorIndex,alphaIndex} from './gl-part-blend.mjs';

function layer(gl,w,h){
  const texture=gl.createTexture(),frame=gl.createFramebuffer();
  gl.bindTexture(gl.TEXTURE_2D,texture);
  gl.texStorage2D(gl.TEXTURE_2D,1,gl.RGBA8,w,h);
  for(const param of [gl.TEXTURE_MIN_FILTER,gl.TEXTURE_MAG_FILTER])gl.texParameteri(gl.TEXTURE_2D,param,gl.NEAREST);
  gl.bindFramebuffer(gl.FRAMEBUFFER,frame);
  gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,texture,0);
  if(gl.checkFramebufferStatus(gl.FRAMEBUFFER)!==gl.FRAMEBUFFER_COMPLETE){
    gl.deleteTexture(texture);gl.deleteFramebuffer(frame);throw Error('部件离屏缓冲分配失败');
  }
  return {texture,frame};
}

export function partLayers(gl,geometry,edges=0,sheets,tinted=false){
  // Tile uniforms cover the rectangle, opacity, optional UV axes and polygon edges.
  const available=gl.getParameter(gl.MAX_FRAGMENT_UNIFORM_VECTORS)-8;
  const vectors=2+(sheets?3:0)+(tinted?4:0);
  const vertexSlots=Math.floor(gl.getParameter(gl.MAX_VERTEX_UNIFORM_VECTORS)/vectors);
  const capacity=Math.min(32,vertexSlots,Math.floor(available/(edges+1)));
  if(capacity<1)throw Error('裁剪边数超出当前显卡的片元参数上限，请使用 SVG');
  const flags='#define TILE_COUNT '+capacity+'\n'+(tinted?'#define GROUP_TINT\n':'')+(sheets?'#define SOURCE_MASK\n':'')+(edges?'#define EDGE_COUNT '+edges+'\n':'');
  const program=linkProgram(gl,vertex,fragment,flags);
  const tint=tinted?groupColors(gl,program,capacity):null;
  const polygon=edges?polygonUniforms(gl,program,edges,capacity):null;
  const location=k=>gl.getUniformLocation(program,k),mode=location('mode'),coverage=location('coverageMode');
  const regions=location('regions[0]'),factors=location('factors[0]');
  const rects=new Float32Array(4*capacity),values=new Float32Array(3*capacity);
  gl.useProgram(program);gl.uniform1i(location('sourceImage'),2);gl.uniform1i(location('destImage'),3);
  const sourceMask=sheets?sourceMaskUniforms(gl,program,capacity,sheets):null;
  gl.useProgram(geometry);
  const pool=[],stack=[];
  let width,height;
  function disposeLayers(){
    for(const l of [...stack,...pool]){gl.deleteTexture(l.texture);gl.deleteFramebuffer(l.frame);}
    stack.length=pool.length=0;
  }
  function prepare(w,h){
    if(w!==width||h!==height){disposeLayers();width=w;height=h;}
  }
  const allocate=()=>pool.pop()??layer(gl,width,height);
  function open(clips){
    if(clips){
      let x=width,y=height,r=0,t=0;
      for(const [i,[u,v,s,w]] of clips.entries()){
        rects.set([2*u/width-1,2*v/height-1,2*s/width-1,2*w/height-1],i*4);
        x=Math.min(u,x);y=Math.min(v,y);r=Math.max(s,r);t=Math.max(w,t);
      }
      gl.enable(gl.SCISSOR_TEST);gl.scissor(x,y,r-x,t-y);
      gl.useProgram(program);gl.uniform4fv(regions,rects,0,4*clips.length);gl.useProgram(geometry);
    }
    const next=allocate();stack.push(next);
    gl.bindFramebuffer(gl.FRAMEBUFFER,next.frame);gl.clear(gl.COLOR_BUFFER_BIT);
  }
  function bind(index,texture){
    gl.activeTexture(gl.TEXTURE0+index);gl.bindTexture(gl.TEXTURE_2D,texture);
  }
  function close(rule,tiles){
    const src=stack.pop(),dst=stack.at(-1);
    const mask=rule.alphaMode==='destination-in'||rule.alphaMode==='destination-out';
    const ordinary=mask||(rule.mode??'normal')==='normal'&&(rule.alphaMode??'over')==='over';
    // Advanced modes read the old destination and write to a separate texture.
    const out=ordinary?dst:allocate();
    gl.bindFramebuffer(gl.FRAMEBUFFER,out?.frame??null);
    gl.useProgram(program);bind(2,src.texture);bind(3,ordinary?src.texture:dst.texture);
    gl.uniform1i(mode,colorIndex(rule.mode));gl.uniform1i(coverage,alphaIndex(mask?'over':rule.alphaMode));
    for(const [i,{alpha,mask,rule:part}] of tiles.entries()){
      values[i*3]=alpha;
      values[i*3+1]=mask?(mask.inverse?-1:1)*mask.points.length:0;
      values[i*3+2]=part.stencil?(part.attachment?.inverse?-1:1):0;
    }
    gl.uniform3fv(factors,values,0,tiles.length*3);
    tint?.(tiles);
    polygon?.(tiles,height);
    sourceMask?.(tiles,width,height);
    if(!ordinary)gl.disable(gl.BLEND);
    // Cover the whole actor tile, including the clear pixels outside the warped mask.
    if(mask)gl.blendFunc(gl.ZERO,rule.alphaMode==='destination-in'?gl.SRC_ALPHA:gl.ONE_MINUS_SRC_ALPHA);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP,0,4,tiles.length);
    if(mask)gl.blendFunc(gl.ONE,gl.ONE_MINUS_SRC_ALPHA);
    if(!ordinary){gl.enable(gl.BLEND);pool.push(stack.pop());stack.push(out);}
    pool.push(src);
    gl.activeTexture(gl.TEXTURE0);gl.useProgram(geometry);
    if(!stack.length)gl.disable(gl.SCISSOR_TEST);
  }
  function stats(){return {textures:pool.length,bytes:pool.length*width*height*4};}
  return {capacity,open,close,prepare,stats,dispose(){disposeLayers();gl.deleteProgram(program);}};
}
