export const localSpanMethod='visible-four-connected-limb-span/1';
export const overlapMethod='visible-limb-native-overlap/1';
const pair=p=>Array.isArray(p)&&p.length===2&&p.every(Number.isFinite);
export const pinEvidence=p=>p.overlapEvidence??p.spanEvidence;

function checkFrame(f){
  if(f&&(!pair(f.point)||!Array.isArray(f.box)||f.box.length!==4||!f.box.every(Number.isFinite)||f.box[2]<=0||f.box[3]<=0))throw Error('绘片局部材料坐标无效');
}

export function checkOverlapEvidence(row,report,targets){
  const p=row.overlapEvidence;
  if(!p)return;
  const counts=[p.revealedPixels,p.changedPixels,p.componentPixels,p.exclusivePixels];
  if(report.overlapMethod!==overlapMethod||p.front!==row.target||!targets.has(p.behind)||p.behind===p.front||
     p.segment!==row.selected||!Object.hasOwn(report.axes,p.previous)||p.previous===p.segment||
     !counts.every(n=>Number.isSafeInteger(n)&&n>0)||p.changedPixels>p.revealedPixels||p.revealedPixels>row.visiblePixels||
     p.exclusivePixels>p.componentPixels||p.exclusiveCandidates?.[0]?.segment!==p.segment||p.previousCandidates?.[0]?.segment!==p.previous)
    throw Error('静止去层的前后件与属侧证据不符');
  checkFrame(p.materialFrame);
}

export function checkSpanEvidence(row,report) {
  const p=row.spanEvidence;
  if(!p)return;
  const counts=[p.componentPixels,p.materialPixels,p.sameAxisPixels,p.competingPixels,p.addedPixels,p.localAdded];
  if(report.localMethod!==localSpanMethod||p.segment!==row.selected||!p.segment?.match(/-(forearm|shin)$/)||
     !counts.every(n=>Number.isSafeInteger(n)&&n>=0)||!p.localAdded||p.localAdded>row.visiblePixels||p.localAdded>p.addedPixels||
     p.materialPixels>p.componentPixels||p.sameAxisPixels+p.competingPixels+p.addedPixels>p.componentPixels||
     !Number.isFinite(p.centerlineShare)||p.centerlineShare<0||p.centerlineShare>1||!Number.isFinite(p.transverseP98)||p.transverseP98<0)throw Error('局部连通绘片证据不完整');
  checkFrame(p.materialFrame);
}

export function spanPoint(report,target,xy) {
  if(!pair(xy))throw Error('请选择原画中有连通证据的局部点');
  const r=report.local.find(p=>p.target===target&&p.xy[0]===xy[0]&&p.xy[1]===xy[1]&&pinEvidence(p)?.materialFrame);
  if(!r)throw Error('这个位置缺少已测的局部材料坐标，请用当前原稿重新测量');
  return r;
}

function pinMesh({point,box}) {
  const [x,y,w,h]=box;
  if(point[0]<=x||point[0]>=x+w||point[1]<=y||point[1]>=y+h)throw Error('请选择轮廓内部的点以建立局部网格');
  const vertices=[[x,y],[x+w,y],[x+w,y+h],[x,y+h],[...point]];
  return {vertices,triangles:[[0,1,4],[1,2,4],[2,3,4],[3,0,4]]};
}

export const matchesSpanVertex=(frame,v)=>!!v&&Math.hypot(v[0]-frame.point[0],v[1]-frame.point[1])<=Math.max(1,...frame.box.slice(2))*1e-7;

export function localLimbContact(model,cmd,row,bone,commands) {
  const skin=model.rig.skins?.find(s=>s.target===cmd.target),frame=pinEvidence(row).materialFrame;
  const mesh=skin?.mesh??pinMesh(frame);
  const vertex=mesh.vertices.findIndex(p=>matchesSpanVertex(frame,p));
  if(vertex<0)throw Error('已有网格在此处缺少顶点，请先在显示的材料位置加顶点并重新测量');
  const hold=cmd.pin.holdBone??'limb-static-hold',bones=model.rig.bones??[],existing=bones.find(b=>b.id===hold);
  const keep=(i)=>skin?.vertexWeights?.[i]??skin?.weights;
  const needsHold=mesh.vertices.some((_,i)=>i!==vertex&&!keep(i));
  if(cmd.pin.holdBone&&!existing)throw Error('局部网格所选的边界参考骨不存在');
  if(needsHold&&hold===bone)throw Error('局部动点和整个边界需要不同的控制');
  if(needsHold&&!cmd.pin.holdBone){
    if(existing&&(existing.evidence?.basis!=='svg-rest-hold'||existing.parent||Object.keys(existing.drivers??{}).length))throw Error('静止参考骨已经被其他控制占用，请显式指定边界骨');
    if(!existing)commands.push({op:'skeleton.set',value:{id:hold,parent:null,x:0,y:0,length:1,angle:0,evidence:{basis:'svg-rest-hold'}}});
  }
  const anchors=mesh.vertices.map((_,i)=>({vertex:i,weights:i===vertex?{[bone]:1}:keep(i)??{[hold]:1}}));
  if(anchors.every(a=>Object.keys(a.weights).length===1&&Object.hasOwn(a.weights,bone)))throw Error('已有整件与动点同骨，请先指定独立的边界权重');
  return {vertex,binding:{mode:'anchors',anchors,...(skin?.mesh?{}:{mesh})}};
}
