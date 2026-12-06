// Evaluated in the editor under the same import map as the registered replay.
async ({donor,rims,bridge,outerStart,firstMoving,afterMoving,inset,rimWidth})=>{
  const {pathSegments}=await import('studio/path-data.mjs');
  const {segmentPolyline}=await import('studio/eye-fit.mjs');
  const {ClipperLib:C}=await import('studio/vector-clipper.mjs');
  const precision=inset/8192,curveTolerance=inset/40;
  const source=pathSegments(donor,{sourceCommands:true});
  const join=s=>s.map(p=>p.raw).join(' '),point=p=>p.join(' ');
  const a=source[firstMoving].from,b=source[afterMoving-1].end;
  const c=pathSegments(bridge).find(s=>s.type==='C');
  const fixed=join(source.slice(outerStart,firstMoving))+' C'+point(c.c1)+' '+point(c.c2)+' '+point(b)+' '+join(source.slice(afterMoving));
  const exposed='M'+point(a)+' '+join(source.slice(firstMoving,afterMoving))+' C'+point(c.c2)+' '+point(c.c1)+' '+point(a)+' Z';

  function rings(d){
    const result=[];
    for(const s of pathSegments(d)){
      if(s.type==='M')result.push([s.end]);
      else if(s.type!=='Z')result.at(-1).push(...segmentPolyline(s,curveTolerance,true).slice(1));
    }
    return result.map(r=>r.map(([x,y])=>({X:Math.round(x/precision),Y:Math.round(y/precision)})));
  }
  const nonzero=C.PolyFillType.pftNonZero;
  function offset(paths,amount){
    const engine=new C.ClipperOffset(2,curveTolerance/precision),out=[];
    engine.AddPaths(C.Clipper.SimplifyPolygons(paths,nonzero),C.JoinType.jtRound,C.EndType.etClosedPolygon);
    engine.Execute(out,amount/precision);return out;
  }
  const allRims=rims.flatMap(({d})=>rings(d).map(r=>C.Clipper.Orientation(r)?r:r.reverse()));
  const engine=new C.Clipper(),inside=[];
  engine.AddPaths(offset(rings(donor),-inset),C.PolyType.ptSubject,true);
  engine.AddPaths(offset(allRims,rimWidth/2),C.PolyType.ptClip,true);
  if(!engine.Execute(C.ClipType.ctIntersection,inside,nonzero,nonzero))throw Error('无法得到原有填色内部的补面');
  // Both exterior contours must have the same winding, including when the author drew clockwise.
  const reverse=!C.Clipper.Orientation(rings(exposed)[0]);
  const concealed=C.Clipper.CleanPolygons(inside,curveTolerance/precision).filter(r=>r.length>=3).map(r=>{
    if(reverse)r.reverse();
    return r.map(({X,Y},i)=>(i?'L':'M')+point([X*precision,Y*precision])).join(' ')+' Z';
  }).join(' ');
  return {fixed,moving:exposed+' '+concealed,opening:join(source.slice(0,outerStart))};
}
