import {digestText} from './resource-digest.mjs';
import {sourceFingerprint} from './source-identity.mjs';
import {listSplice,setValue} from './change-data.mjs';

export function traceEnd(trace,end){
  return trace.points.at(end? -1:0);
}

function handle(trace,end,gap){
  const seq=end?[...trace.points].reverse():trace.points,p=seq[0];
  // Measure the outgoing direction once in original SVG space, avoiding repeated or near-coincident samples.
  let q=seq.at(-1);
  for(const point of seq.slice(1)){
    q=point;if(Math.hypot(q[0]-p[0],q[1]-p[1])>=gap/3)break;
  }
  const length=Math.hypot(p[0]-q[0],p[1]-q[1]);
  if(length<=1e-8)throw Error('所选可见发丝端点没有可用切向');
  return p.map((x,i)=>x+(x-q[i])*gap/(3*length));
}

export function continuationChoices(structure){
  const hair=new Set(structure?.parts.filter(p=>p.status!=='rejected'&&['hair','strand'].includes(p.kind)).map(p=>p.id));
  return (structure?.hairTracks?.visible??[]).filter(f=>hair.has(f.surfaceCandidate)&&f.points?.length>=2);
}

export function localContinuation(model,cmd){
  const s=model.structure,fp=sourceFingerprint(model),ends=cmd.ends,note=String(cmd.note??'').trim();
  if(!s||s.sourceFingerprint!==fp)throw Error('请先对当前原图重新分析，再指定两段可见发丝');
  if(!note)throw Error('请记录局部连接的可见依据');
  if(!Array.isArray(ends)||ends.length!==2||!ends.every(e=>Array.isArray(e)&&e.length===2&&[0,1].includes(e[1])))
    throw Error('需要两个不同可见片段的端点');
  const available=continuationChoices(s);
  const traces=ends.map(([id])=>available.find(f=>String(f.id)===String(id)));
  if(traces.some(f=>!f)||traces[0].surfaceCandidate===traces[1].surfaceCandidate)throw Error('请选择分属两个可编辑绘片的可见发丝端点');
  const [a,b]=ends.map(([,end],i)=>traceEnd(traces[i],end)),gap=Math.hypot(b[0]-a[0],b[1]-a[1]);
  if(gap<=1e-8)throw Error('两端重合，请使用共享边连接');
  const ctrl=cmd.handles??traces.map((f,i)=>handle(f,ends[i][1],gap));
  if(!Array.isArray(ctrl)||ctrl.length!==2||!ctrl.every(p=>Array.isArray(p)&&p.length===2&&p.every(Number.isFinite)))
    throw Error('两枚控制柄使用原稿 SVG 坐标');
  const part=traces[0].surfaceCandidate,owner=traces[1].surfaceCandidate,cubic=[a,...ctrl,b];
  const signature=[[part,a,ctrl[0]],[owner,b,ctrl[1]]].map(v=>JSON.stringify(v)).sort();
  const id='manual-hair/'+digestText(JSON.stringify(signature)).slice(0,24);
  return {id,type:'strand-continuation',part,owner,status:'candidate',ends:ends.map(([id,end])=>[String(id),end]),
    cubic,hypothesis:'local-proposal',evidence:'local-endpoint-choice-with-unseen-cubic',
    review:{source:'local-selection',note,revision:model.revision,sourceFingerprint:fp,
      visibleContours:traces.map(f=>({id:f.id,points:structuredClone(f.points)}))}};
}

export function addLocalContinuation(model,cmd){
  const row=localContinuation(model,cmd),rows=model.structure.connections??[];
  if(rows.some(c=>c.id===row.id))throw Error('这组局部端点与控制柄已经保存');
  const path=['structure','connections'];
  return [model.structure.connections?listSplice(model,path,rows.length,0,[row]):setValue(model,path,[row])];
}
