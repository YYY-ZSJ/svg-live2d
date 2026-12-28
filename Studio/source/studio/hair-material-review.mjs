import {setValue} from './change-data.mjs';
import {sourceFingerprint} from './source-identity.mjs';

const box=b=>Array.isArray(b)&&b.length===4&&b.every(Number.isFinite)&&b[2]>b[0]&&b[3]>b[1];
const point=p=>Array.isArray(p)&&p.length===2&&p.every(Number.isFinite);

export function reviewHairMaterials(model,index,cmd){
  const s=model.structure,at=s?.connections?.findIndex(c=>c.id===cmd.id)??-1,c=s?.connections?.[at];
  const e=cmd.evidence,fp=sourceFingerprint(model);
  if(!c||c.type!=='strand-continuation'||c.status!=='confirmed'||c.review?.sourceFingerprint!==fp||
      e?.schema!==1||e.basis!=='native-two-sided-fill-contribution'||e.connection!==c.id||e.sourceFingerprint!==fp)
    throw Error('请先确认当前原稿的两段连接，再测量配对的填色表面');
  if(e.sourceRevision!==model.revision)throw Error('工程版本有变，请重新测量填色');
  const ink=[c.part,c.owner].map(id=>s.parts.find(p=>p.id===id)?.targets);
  if(!Array.isArray(e.ink)||ink.some((t,i)=>t?.length!==1||t[0]!==e.ink[i]))throw Error('材质测量与已确认的描边对象不符');
  const ids=cmd.targets,note=cmd.note?.trim();
  if(!Array.isArray(ids)||ids.length>16||new Set(ids).size!==ids.length||!note)
    throw Error('请选择不同的填色源件并记录复核依据');
  if(!box(e.inkBounds)||!Number.isInteger(e.gridCells)||e.gridCells<2||e.gridCells>24||
      !Array.isArray(e.pixelSize)||e.pixelSize.length!==2||e.pixelSize.some(n=>!Number.isInteger(n)||n<1))
    throw Error('材质证据缺少测量范围或分辨率');
  const selected=ids.map(id=>{
    const p=e.candidates?.find(r=>r.target===id);
    const front=s.hairTracks?.nativePairScopes?.[c.nativePairScope]?.foreground;
    if(!p||id===front||index.get(id)?.[0]!=='path'||e.ink.includes(id)||!box(p.bounds)||!Array.isArray(p.pins)||!p.pins.every(point)||
        !Array.isArray(p.support)||p.support.length!==2||p.support.some(v=>!Number.isInteger(v.edgeAndVisibleFill)||v.edgeAndVisibleFill<0))
      throw Error('填色缺少独立的原画边缘证据 '+id);
    return structuredClone(p);
  });
  const record={sourceFingerprint:fp,measurementBasis:e.basis,revision:model.revision,source:'local-review',note,
    ink:[...e.ink],inkBounds:[...e.inkBounds],gridCells:e.gridCells,pixelSize:[...e.pixelSize],suggested:e.suggested??null,selected};
  if(e.sourceMeasurement!==undefined){
    if(!['native-alpha-planes','original-removal-and-single-source-alpha'].includes(e.sourceMeasurement)||
       !Number.isInteger(e.candidateCountMeasured)||e.candidateCountMeasured<selected.length||
       !Number.isInteger(e.unsupportedPaints)||e.unsupportedPaints<0||typeof e.nativeEdgePrefilter!=='boolean')
      throw Error('原画贡献测量的范围或方式无效');
    record.sourceMeasurement=e.sourceMeasurement;record.candidateCountMeasured=e.candidateCountMeasured;
    record.nativeEdgePrefilter=e.nativeEdgePrefilter;record.unsupportedPaints=e.unsupportedPaints;
  }
  return [setValue(model,['structure','connections',at,'review'],{...c.review,materials:record})];
}

export function hairMaterialField(model,review){
  if(!review?.selected?.length)return null;
  if(review.sourceFingerprint!==sourceFingerprint(model))throw Error('填色复核记录已过期，请重新测量');
  const boxes=[review.inkBounds,...review.selected.map(r=>r.bounds)];
  const pad=Math.max(model.view[2]/review.pixelSize[0],model.view[3]/review.pixelSize[1]);
  const bounds=[Math.min(...boxes.map(b=>b[0]))-pad,Math.min(...boxes.map(b=>b[1]))-pad,
    Math.max(...boxes.map(b=>b[2]))+pad,Math.max(...boxes.map(b=>b[3]))+pad];
  const pins=review.selected.flatMap(r=>r.pins);
  return {bounds,pins,cells:review.gridCells};
}

// Review can update the material domain of an existing rig after the maker edits its knots or drivers.
export function applyHairMaterials(model,c){
  const curve=model.rig.curves?.find(r=>r.evidence?.continuation===c.id);
  if(!curve)throw Error('请先绑定两段原画，再更新它们的共同材质');
  const review=c.review.materials,materialField=hairMaterialField(model,review),selected=review?.selected??[];
  const current=(model.rig.meshLinks??[]).filter(l=>l.evidence?.continuation===c.id&&l.evidence?.materialRole==='paired-fill');
  const stripped={...curve};delete stripped.materialField;
  const commands=current.filter(l=>!selected.some(r=>r.target===l.target)).map(l=>({op:'meshLink.remove',id:l.id}));
  commands.push({op:'curve.set',value:{...stripped,...(materialField?{materialField}:{})}});
  for(const {target} of selected){
    const id=curve.id+'/paint/'+target;
    if((model.rig.meshLinks??[]).some(l=>(l.target===target||l.id===id)&&!current.includes(l))||
       (model.rig.curves??[]).some(l=>l.target===target)||(model.rig.skins??[]).some(l=>l.target===target))
      throw Error('绘片已有独立材质绑定 '+target);
    commands.push({op:'meshLink.set',value:{id,sourceKind:'curve',source:curve.id,target,render:'path',
      evidence:{...curve.evidence,materialRole:'paired-fill'}}});
  }
  return commands;
}
