import {at} from './geometry.mjs';

// Store x at the lower Y, the Y interval and dx/dy. A half-open Y interval
// counts shared vertices once, including concave and self-crossing boundaries.
export const polygonCoverage=`
#ifdef EDGE_COUNT
uniform vec4 edges[EDGE_COUNT*TILE_COUNT];
uniform vec4 maskBoxes[TILE_COUNT];
flat in highp int edgeCount;
flat in highp int tile;
float coverage(){
  if(edgeCount==0)return 1.;
  vec2 p=gl_FragCoord.xy;
  vec4 maskBox=maskBoxes[tile];
  float value=0.;
  if(all(greaterThanEqual(p,maskBox.xy))&&all(lessThanEqual(p,maskBox.zw))){
    vec4 x=p.x+vec4(-.125,.375,-.375,.125);
    vec4 y=p.y+vec4(-.375,-.125,.125,.375);
    vec4 hits=vec4(0.);
    for(int i=0;i<abs(edgeCount);i++){
      vec4 edge=edges[tile*EDGE_COUNT+i];
      hits+=(step(edge.y,y)-step(edge.z,y))*step(x,edge.x+(y-edge.y)*edge.w);
    }
    value=dot(mod(hits,2.),vec4(.25));
  }
  return edgeCount<0?1.-value:value;
}
#else
float coverage(){return 1.;}
#endif
`;

export function polygonUniforms(gl,program,capacity,tiles){
  const box=gl.getUniformLocation(program,'maskBoxes[0]'),boxes=new Float32Array(tiles*4);
  const edges=gl.getUniformLocation(program,'edges[0]'),data=new Float32Array(capacity*tiles*4);
  function write(mask,view,height,slot){
    const points=mask.points.map(p=>{const [x,y]=at(view,p);return [x,height-y];});
    let lowX=Infinity,lowY=Infinity,highX=-Infinity,highY=-Infinity;
    let previous=points.at(-1),offset=slot*capacity*4;
    for(const next of points){
      const [a,b]=previous[1]<next[1]?[previous,next]:[next,previous];
      lowX=Math.min(lowX,next[0]);lowY=Math.min(lowY,next[1]);
      highX=Math.max(highX,next[0]);highY=Math.max(highY,next[1]);
      data[offset++]=a[0];data[offset++]=a[1];data[offset++]=b[1];
      data[offset++]=b[1]===a[1]?0:(b[0]-a[0])/(b[1]-a[1]);
      previous=next;
    }
    boxes.set([lowX-.5,lowY-.5,highX+.5,highY+.5],slot*4);
    return offset;
  }
  return (group,height)=>{
    let last=0;
    for(const [i,{mask,viewport}] of group.entries())if(mask)last=write(mask,viewport,height,i);
    if(!last)return;
    gl.uniform4fv(box,boxes,0,group.length*4);
    gl.uniform4fv(edges,data,0,last);
  };
}
