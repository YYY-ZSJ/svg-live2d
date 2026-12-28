import {setValue} from './change-data.mjs';
import {sourceFingerprint} from './source-identity.mjs';
import {svgStructure} from './structure-svg.mjs';
import {reviewRecord} from './reviewed-part.mjs';
import {digestText} from './resource-digest.mjs';
import {sourceSpaces} from './binding-anchors.mjs';
import {pathSegments} from './path-data.mjs';
import {segmentPolyline} from './eye-fit.mjs';
import {sameStrokeSpace,simplifyTrace} from './hair-continuation.mjs';
import {at} from './geometry.mjs';

const pair=p=>Array.isArray(p)&&p.length===2&&p.every(Number.isFinite);
export const nativeStrokeSampling=Object.freeze({visibleRunPx:4,sampleSpacingPx:.5,minimumInk:2,coveredAlpha:128,opaqueAlpha:250});
function validateRecord(m,index,current){
  if(m?.schema!==1||m.basis!=='native-stroked-subpath-alpha'||!/^stroke\/[a-f0-9]{64}$/.test(m.id)||
    !/^[a-f0-9]{64}$/.test(m.sourceFingerprint)||!Number.isSafeInteger(m.sourceRevision)||
    !Array.isArray(m.strokes)||!m.foreground||!pair(m.pixelSize)||m.pixelSize.some(n=>!Number.isInteger(n)||n<1)||
    !Array.isArray(m.view)||m.view.length!==4||!m.view.every(Number.isFinite)||!(m.step>0)||!Number.isFinite(m.step))throw Error('原生笔触测量记录无效');
  const key=[m.selection,m.localOrder??null,m.foreground,m.strokes.map(s=>s.target),m.view,...m.pixelSize];
  if(!['specified-source-paths','foreground-alpha-and-source-bounds','native-paint-removal-pair'].includes(m.selection)||m.id!=='stroke/'+digestText(JSON.stringify(key))||
    Object.entries(nativeStrokeSampling).some(([field,value])=>m[field]!==value))throw Error('笔触记录的查询标识或采样依据不符');
  if(current&&!index.has(m.foreground))throw Error('笔触测量引用的前件已移除');
  const ids=new Set();
  for(const s of m.strokes){
    if(ids.has(s.target)||!s.target||!Array.isArray(s.subpaths))throw Error('笔触测量的源件重复或缺失');
    ids.add(s.target);
    if(s.withheld)continue;
    const n=index.get(s.target);
    if(!Array.isArray(s.localToRoot)||s.localToRoot.length!==6||!s.localToRoot.every(Number.isFinite))throw Error('原生笔触缺少材料坐标系');
    if(current&&(n?.[0]!=='path'||s.pathHash!==digestText(n[1].d)))throw Error('原生笔触与登记的 d 不同');
    for(const [i,p] of s.subpaths.entries()){
      if(p.index!==i)throw Error('笔触子路径顺序无效');
      if(p.withheld)continue;
      if(!(p.length>0)||!Array.isArray(p.spans))throw Error('子路径长度或遮住区间无效');
      for(const span of p.spans){
        const [a,b]=span.range??[];
        if(!pair(span.range)||a<0||a>=b||b>p.length+1e-6||!Array.isArray(span.points)||span.points.length<3||
          !span.points.every(pair)||!Number.isInteger(span.opaqueSamples)||span.opaqueSamples<1)throw Error('隐藏原笔触的材料区间或采样无效');
      }
    }
  }
}

export function checkSourceStrokes(model,index){
  const records=model.structure?.sourceStrokes;if(!records)return;
  if(!Array.isArray(records)||new Set(records.map(r=>r.id)).size!==records.length)throw Error('笔触记录标识重复');
  const fingerprint=sourceFingerprint(model);
  for(const r of records)validateRecord(r,index,r.sourceFingerprint===fingerprint);
}

export function importStrokeRecord(model,index,cmd){
  const v=cmd.value,fp=sourceFingerprint(model);
  if(v?.sourceRevision!==model.revision||v.sourceFingerprint!==fp)throw Error('工程已变化，请重新检查当前源笔触');
  validateRecord(v,index,true);
  const records=(model.structure?.sourceStrokes??[]).filter(r=>r.id!==v.id).concat([structuredClone(v)]);
  if(model.structure)return [setValue(model,['structure','sourceStrokes'],records)];
  return [setValue(model,['structure'],{...svgStructure(model),sourceStrokes:records})];
}

function originalSpine(index,model,stroke,tolerance){
  const d=index.get(stroke.target)?.[1].d;
  if(!d||digestText(d)!==stroke.pathHash)throw Error('原生笔触的 d 已变更');
  const matrix=sourceSpaces(model.source.svg).get(stroke.target).local;
  if(!sameStrokeSpace(matrix,stroke.localToRoot))throw Error('现有曲线绑定器无法重现此 CSS 或 viewport 的坐标，请先将变换写入独立组');
  const segments=pathSegments(d);
  if(segments.filter(s=>s.type==='M').length!==1||segments.some(s=>s.type==='Z'))throw Error('整笔绑定需要单条开放的原生路径');
  const scale=Math.hypot(...matrix.slice(0,4)),points=[at(matrix,segments[0].end)];
  for(const s of segments.slice(1))for(const p of segmentPolyline(s,tolerance/scale,true).slice(1)){
    const q=at(matrix,p),last=points.at(-1);
    if(Math.hypot(q[0]-last[0],q[1]-last[1])>1e-8)points.push(q);
  }
  if(points.length<2)throw Error('源笔触长度为零');
  const reduced=simplifyTrace(points,tolerance);
  if(reduced.length===2)reduced.splice(1,0,reduced[0].map((x,i)=>(x+reduced[1][i])/2));
  return reduced;
}

export function bindSourceStroke(model,index,cmd){
  const record=model.structure?.sourceStrokes?.find(r=>r.id===cmd.id);
  if(!record||record.sourceFingerprint!==sourceFingerprint(model))throw Error('请先检查并记录当前源稿中的隐藏笔触');
  const stroke=record.strokes.find(s=>s.target===cmd.target),p=stroke?.subpaths[0];
  if(stroke?.subpaths.length!==1||!p?.spans?.length)throw Error('整笔绑定需要一条完整开放的源子路径与可证实的被遮弧段');
  if(!['start','end'].includes(cmd.root))throw Error('请选择原生笔触的发根端');
  const gain=cmd.gain??1,parameter=cmd.parameter??'hairMotion',id='source-stroke/'+stroke.target;
  if(!Number.isFinite(gain)||typeof parameter!=='string'||!parameter)throw Error('请指定有效的角度参数及增益');
  const prior=(model.rig.curves??[]).find(c=>c.id===id||c.target===stroke.target);
  if(prior&&(prior.id!==id||prior.evidence?.source!=='native-stroked-subpath-alpha'))throw Error('源件已绑定其他曲线，请先检查并解除旧曲线');
  const commands=[];
  if(!Object.hasOwn(model.rig.parameters,parameter))commands.push({op:'param.set',id:parameter,value:{min:-20,max:20,default:0,unit:'°'}});
  const spine=originalSpine(index,model,stroke,record.step/4);if(cmd.root==='end')spine.reverse();
  commands.push({op:'curve.set',fit:true,value:{id,target:stroke.target,spine,space:'svg-rest',tolerance:record.step/4,
    controls:[{u:0,drivers:[]},{u:.5,drivers:[{parameter,gain:gain/2}]},{u:1,drivers:[{parameter,gain}]}],
    evidence:{source:record.basis,measurement:record.id,pathHash:stroke.pathHash,subpath:p.index,root:cmd.root,
      sourceFingerprint:record.sourceFingerprint,...(cmd.reviewer?{review:reviewRecord(model,cmd)}:{})}}});
  return commands;
}
