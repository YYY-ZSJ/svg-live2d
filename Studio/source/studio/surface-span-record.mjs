import {setValue} from './change-data.mjs';
import {digestText} from './resource-digest.mjs';
import {sourceFingerprint} from './source-identity.mjs';
import {svgStructure} from './structure-svg.mjs';

const point=p=>Array.isArray(p)&&p.length===2&&p.every(Number.isFinite);
const hash=s=>typeof s==='string'&&/^[a-f0-9]{64}$/.test(s);
const key=v=>digestText(JSON.stringify([v.sourceFingerprint,v.pixelSize,v.samples.map(s=>s.point)]));
const decisions=new Set(['reviewed','uncertain','rejected']);

function checkObservation(v,index){
  if(!v||v.basis!=='operator-three-points'||v.space!=='svg-rest-user'||v.semanticHair!=='unknown'||
    !hash(v.sourceFingerprint)||!hash(v.alphaSha256)||!Number.isInteger(v.sourceRevision)||v.sourceRevision<0||
    !Array.isArray(v.view)||v.view.length!==4||!v.view.every(Number.isFinite)||v.view[2]<=0||v.view[3]<=0||
    !point(v.pixelSize)||!v.pixelSize.every(n=>Number.isInteger(n)&&n>0&&n<=1536)||
    !Array.isArray(v.samples)||v.samples.length!==3||typeof v.reason!=='string'||!v.reason)
    throw Error('三点核对缺少原画取景或来源');
  const [x,y,w,h]=v.view,[pw,ph]=v.pixelSize;
  for(const s of v.samples){
    if(!s||!point(s.point)||!point(s.pixel)||!s.pixel.every(Number.isInteger)||
      s.pixel[0]!==Math.floor((s.point[0]-x)*pw/w)||s.pixel[1]!==Math.floor((s.point[1]-y)*ph/h)||
      s.pixel[0]<0||s.pixel[0]>=pw||s.pixel[1]<0||s.pixel[1]>=ph||!Number.isInteger(s.alpha)||s.alpha<0||s.alpha>255||
      (s.target!==null&&(typeof s.target!=='string'||!s.target||index&&!index.has(s.target)))||
      s.state!==(s.alpha===0?'source-empty':s.target?'paint-observed':'unresolved-paint')||s.alpha===0&&s.target!==null)
      throw Error('点击点、可见来源和实际原画像素不一致');
  }
  const [f,a,b]=v.samples,route=v.nativePixelRoute,proved=v.status==='existing-paint'||v.status==='transparent-opening';
  if(new Set(v.samples.map(s=>s.pixel.join(','))).size!==3||f.target!==v.front||
      !['existing-paint','transparent-opening','different-visible-sources','unresolved'].includes(v.status)||
      (v.target!==null&&v.target!==a.target)||v.status==='different-visible-sources'&&
      (!f.target||[a,b].some(s=>s.state==='unresolved-paint'||s.target===f.target)||a.target===b.target))
    throw Error('三点核对的来源或状态无效');
  if(!proved){if(route!==null)throw Error('待定区域无法保存为已核实的原画路线');return;}
  if(!f.target||a.target!==b.target||a.target!==v.target||f.target===a.target||
    ![a,b].every(s=>s.state===(v.status==='transparent-opening'?'source-empty':'paint-observed'))||
    !['native-alpha-contributions','original-composition-differences','single-source-colour-response'].includes(v.measurement)||
    !Array.isArray(route?.points)||route.points.length<2||!route.points.every(p=>point(p)&&p[0]>=x&&p[0]<=x+w&&p[1]>=y&&p[1]<=y+h)||
    !Number.isInteger(route.samples)||route.samples<route.points.length||!Number.isInteger(route.connectedPaintPixels)||
    route.connectedPaintPixels<route.samples||!Number.isFinite(route.lengthPx)||route.lengthPx<=0||
    !Number.isFinite(route.maximumTipClearancePx)||route.maximumTipClearancePx<0||route.maximumTipClearancePx>6)
    throw Error('连续原画路线缺少两个点击端点与真实来源');
  for(const [p,s] of [[route.points[0],a],[route.points.at(-1),b]]){
    const dx=(p[0]-x)*pw/w-.5-s.pixel[0],dy=(p[1]-y)*ph/h-.5-s.pixel[1];
    if(Math.hypot(dx,dy)>6.001)throw Error('保存的原画路线没有抵达两端');
  }
}

export function checkSurfaceSpans(model,index){
  const rows=model.structure?.spanReviews;if(rows===undefined)return;
  if(!Array.isArray(rows))throw Error('三点核对记录格式无效');
  const ids=new Set(),fp=sourceFingerprint(model);
  for(const r of rows){
    if(!r||r.source!=='operator-review'||typeof r.note!=='string'||!r.note.trim())throw Error('三点核对记录缺少操作者依据');
    checkObservation(r.observation,r.observation?.sourceFingerprint===fp?index:null);
    if(ids.has(r.id)||r.id!==key(r.observation)||!decisions.has(r.decision))throw Error('三点核对记录身份或依据无效');
    ids.add(r.id);
  }
}

export function reviewSurfaceSpan(model,index,cmd){
  const structure=model.structure??svgStructure(model),rows=structure.spanReviews??[];
  const prior=rows.find(r=>r.id===cmd.id);
  if(cmd.remove===true){
    if(!prior)throw Error('找不到要删除的三点核对记录');
    return [setValue(model,['structure','spanReviews'],rows.filter(r=>r!==prior))];
  }
  if(cmd.id&&!prior)throw Error('找不到要修改的三点核对记录');
  const v=prior?.observation??cmd.value;
  if(!v||!prior&&v.sourceRevision!==model.revision||v.sourceFingerprint!==sourceFingerprint(model)||
    JSON.stringify(v.view)!==JSON.stringify(model.view))throw Error('原画或版本已变化，请重新核对三个点');
  checkObservation(v,index);
  if(!decisions.has(cmd.decision)||typeof cmd.note!=='string'||!cmd.note.trim())throw Error('请填写局部判断和依据');
  const id=key(v),row={id,source:'operator-review',decision:cmd.decision,note:cmd.note.trim(),observation:structuredClone(v)};
  const next=[...rows.filter(r=>r.id!==id),row];
  return [model.structure?setValue(model,['structure','spanReviews'],next):setValue(model,['structure'],{...structure,spanReviews:next})];
}
