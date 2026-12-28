function colorHex(color){
  const channels=[color?.r,color?.g,color?.b];
  if(!channels.every(Number.isFinite))return null;
  return '#'+channels.map(c=>Math.max(0,Math.min(255,Math.round(c))).toString(16).padStart(2,'0')).join('');
}

// Each Photoshop knot contains the incoming handle, anchor and outgoing handle
// in document pixels. Keep collapsed handles cubic so a later edit can bend them.
function closedCurve({knots,open,operation}){
  if(open||!['combine',undefined].includes(operation)||knots.length<2)return null;
  const points=knots.map(k=>k.points);
  if(!points.every(k=>k.length===6&&k.every(Number.isFinite)))return null;
  const xy=(p,i)=>p[i]+' '+p[i+1];
  let d='M'+xy(points[0],2);
  for(const [i,p] of points.entries()){
    const next=points[(i+1)%points.length];
    d+='C'+xy(p,4)+' '+xy(next,0)+' '+xy(next,2);
  }
  return d+'Z';
}

export function psdShape(layer){
  const {vectorFill,vectorStroke,vectorMask:mask}=layer;
  if(vectorFill?.type!=='color'||vectorStroke?.strokeEnabled||vectorStroke?.fillEnabled===false||
    !mask||mask.disable||mask.invert||mask.fillStartsWithAllPixels||layer.effects||layer.realMask||
    layer.mask&&!layer.mask.disabled||layer.placedLayer||layer.text)return;
  if(mask.paths.length!==1)return;
  const path=mask.paths[0],fill=colorHex(vectorFill.color),d=closedCurve(path);
  if(fill&&d)return {d,fill,'fill-rule':path.fillRule==='even-odd'?'evenodd':'nonzero'};
}
