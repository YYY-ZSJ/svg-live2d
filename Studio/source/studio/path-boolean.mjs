import {ClipperLib} from './vector-clipper.mjs';
import {pathSegments} from './path-data.mjs';
import {segmentPolyline} from './eye-fit.mjs';
import {at,invert} from './geometry.mjs';

const type={union:ClipperLib.ClipType.ctUnion,intersection:ClipperLib.ClipType.ctIntersection,difference:ClipperLib.ClipType.ctDifference};
const fill={nonzero:ClipperLib.PolyFillType.pftNonZero,evenodd:ClipperLib.PolyFillType.pftEvenOdd};

function contours(operand,tolerance){
  const {matrix,d,id}=operand,norm=Math.hypot(...matrix.slice(0,4));
  invert(matrix);
  const rings=[];let ring=[];
  function finish(closed){
    if(ring.length>1){
      const end=ring.at(-1),start=ring[0],coincident=end[0]===start[0]&&end[1]===start[1];
      if(!closed&&!coincident)throw Error(id+' 含开放子路径，请先闭合');
      if(coincident)ring.pop();
      if(ring.length<3)throw Error(id+' 存在退化轮廓');
      rings.push(ring);
    }
    ring=[];
  }
  for(const s of pathSegments(d)){
    if(s.type==='M'){finish(false);ring=[at(matrix,s.end)];continue;}
    if(!ring.length)ring.push(at(matrix,s.from));
    if(s.type==='Z'){finish(true);continue;}
    const polyline=segmentPolyline(s,tolerance/norm,true);
    for(let i=1;i<polyline.length;i++)ring.push(at(matrix,polyline[i]));
  }
  finish(false);
  if(!rings.length)throw Error(id+' 没有闭合填充轮廓');
  return rings;
}
function quantize(rings,origin,step){
  return rings.map(ring=>ring.map(p=>{
    const [X,Y]=p.map((v,i)=>Math.round((v-origin[i])/step));
    if(!Number.isSafeInteger(X)||!Number.isSafeInteger(Y)||Math.max(Math.abs(X),Math.abs(Y))>ClipperLib.ClipperBase.hiRange)throw Error('当前范围超出整数裁剪器的坐标精度，请增大容差');
    return {X,Y};
  }));
}
function add(engine,rings,role,id){
  for(const ring of rings)if(!engine.AddPath(ring,role,true))throw Error(id+' 的轮廓在所选精度下退化，请检查几何或减小容差');
}

export function booleanContours(operands,operation,tolerance){
  if(!Object.hasOwn(type,operation)||!Number.isFinite(tolerance)||tolerance<=0)throw Error('需要并、交或差及正的布尔容差');
  const contoursByObject=operands.map(o=>contours(o,tolerance*.75));
  // A local integer origin keeps a small drawing accurate even when far from the root origin.
  const origin=contoursByObject[0][0][0],step=tolerance/8;
  const paths=contoursByObject.map(rings=>quantize(rings,origin,step));
  let result=paths[0],subjectFill=fill[operands[0].fillRule];
  for(let i=1;i<paths.length;i++){
    const engine=new ClipperLib.Clipper(),next=[];
    add(engine,result,ClipperLib.PolyType.ptSubject,operands[0].id);
    add(engine,paths[i],ClipperLib.PolyType.ptClip,operands[i].id);
    if(!engine.Execute(type[operation],next,subjectFill,fill[operands[i].fillRule]))throw Error('裁剪器未能完成这些轮廓的布尔运算');
    result=next;subjectFill=fill.nonzero;
  }
  const local=invert(operands[0].matrix);
  const toLocal=p=>at(local,[origin[0]+p.X*step,origin[1]+p.Y*step]);
  const d=result.map(ring=>ring.map((p,i)=>(i?'L':'M')+toLocal(p).join(' ')).join(' ')+' Z').join(' ');
  return {d,gridStep:step,inputVertices:paths.map(rings=>rings.reduce((sum,r)=>sum+r.length,0)),outputRings:result.length,outputVertices:result.reduce((n,r)=>n+r.length,0)};
}
