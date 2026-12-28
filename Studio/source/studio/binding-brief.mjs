import fs from 'node:fs';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {documentSession} from './model.mjs';
import {sourceFingerprint} from './source-identity.mjs';
import {witnessKinds} from './paint-witness.mjs';
import {bindingCatalog,candidatePage} from './binding-candidates.mjs';
import {reviewedActions} from './binding-plan.mjs';

export const bindingHelp={
  usage:['binding-brief 工程 [规格JSON|文件|-]','binding-plan 工程 规格 新命令.json','apply 工程 新命令.json'],
  query:'table=parts|links|strokes|ink。q owner kind status source bound refs paint(ink) hypothesis(links) region:[x,y,宽,高] inside cursor limit≤30 detail。box=[左,上,右,下]。report 可指向 native-pairs 或 source-stroke 的 JSON，按需指定 foreground。',
  plan:'带回 key 和相同报告。refs 按页中短号。p 部件可 confirm/reject/bind，control=rigid|curve。l 续线绑定 root=part|owner。s 整笔绑定 root=start|end。i 原画只读。先核对再写 note。',
  proof:'python studio/ink_proof.py 工程 新目录 --surface <owner> --stroke <id> --width 1024 --material-width 2048 --contour --check',
  check:'python studio/ink_proof_check.py 校样 参考',
  examples:[{table:'parts',q:'hair',bound:false},{key:'从上一步复制',note:'核对发根后同步摆动',actions:[{refs:['p1','p2'],do:'bind',as:'hair',parameter:'sway'}]}]
};

function observation(report,foreground){
  if(report===undefined){
    if(foreground!==undefined)throw Error('foreground 需与 report 一起使用');
    return null;
  }
  if(!report||typeof report!=='object')throw Error('请指定 report 文件');
  if(!Array.isArray(report.reports)){
    if(foreground!==undefined&&foreground!==report.foreground)throw Error('报告前件不匹配');
    return report;
  }
  if(foreground===undefined)return report.automatic;
  const selected=report.reports.find(r=>r.foreground===foreground);
  if(!selected)throw Error('报告中没有该 foreground');
  return selected;
}

function frontPage(report,{cursor=0,limit=8}){
  if(!Number.isSafeInteger(cursor)||cursor<0||!Number.isSafeInteger(limit)||limit<1||limit>30)throw Error('分页范围无效');
  const total=report.reports.length;
  return {table:'fronts',total,next:cursor+limit<total?cursor+limit:undefined,cols:'foreground inferred alternative',
    rows:report.reports.slice(cursor,cursor+limit).map(r=>{
      const count=r.connections.filter(c=>c.hypothesis==='inferred').length;
      return [r.foreground,count,r.connections.length-count];
    }),hint:'没有唯一自动方案。核对后传 foreground 重新查询。'};
}

function context(model,{report,foreground,table}){
  const session=documentSession(model),fp=sourceFingerprint(model),prefix=[];
  const value=observation(report,foreground);
  if(report&&!value)throw Error('请指定报告中的 foreground');
  if(value){
    const stroke=value.basis==='native-stroked-subpath-alpha';
    if(!stroke&&value.basis!=='native-endpoint-paint-removal')throw Error('report 需为 native-pairs 或 source-stroke 报告');
    prefix.push({op:stroke?'structure.strokeImport':'structure.nativePairImport',value});
    table??=stroke?'strokes':'links';
  }else if(!model.structure&&table!=='ink')prefix.push({op:'structure.analyze'});
  const draft=prefix.length?session.preview({op:'batch',commands:prefix}).model:model;
  const marks=witnessKinds(draft.structure?.paintWitnesses,fp,draft.source.svg);
  const catalog=bindingCatalog(draft,fp,marks,value);
  // Include the ordered working set. Different reports at the same revision can reuse l1/s1.
  const key=createHash('sha256').update(JSON.stringify([model.revision,fp,draft.structure,model.rig,value?.scope??value?.id])).digest('hex').slice(0,20);
  return {catalog,session,key,prefix,table:table??'parts',value};
}

function checkFields(spec,allowed){
  const unknown=Object.keys(spec).filter(k=>!['key','report','foreground',...allowed].includes(k));
  if(unknown.length)throw Error('规格字段无效 '+unknown.join(','));
}

export function bindingBrief(model,q={}){
  checkFields(q,['table','limit','cursor','owner','region','inside','source','refs','status','kind','bound','q','detail','hypothesis','paint']);
  if(q.report?.reports&&q.foreground===undefined&&(!q.report.automatic||q.table==='fronts')){
    const {sourceFingerprint:fp,sourceRevision:revision}=q.report;
    if(revision!==model.revision||fp!==sourceFingerprint(model))throw Error('报告依据已过期，请重新测量');
    return frontPage(q.report,q);
  }
  const {catalog,table,key,value}=context(model,q);
  if(q.key!==undefined&&q.key!==key)throw Error('候选已变化，请从第一页重新查询');
  const page=candidatePage(catalog,{...q,table});
  return {key,revision:model.revision,view:model.view,foreground:value?.foreground,...page};
}

export function bindingPlan(model,spec){
  checkFields(spec,['actions','note','record']);
  const {catalog,session,key,prefix}=context(model,spec);
  if(spec.key!==key)throw Error('key 不符，请对当前工程和同一报告重跑 binding-brief');
  if(spec.record!==undefined&&(spec.record!==true||spec.actions!==undefined||!spec.report))throw Error('仅记录报告时使用 record:true，不同时指定 actions');
  const plan=spec.record?{items:0,commands:[]}:reviewedActions(catalog,spec);
  const command={op:'batch',expectRevision:model.revision,expectSourceFingerprint:catalog.fingerprint,commands:[...prefix,...plan.commands]};
  const {revision}=session.preview(command);
  const ops={};
  for(const {op} of command.commands)ops[op]=(ops[op]??0)+1;
  return {command,summary:{items:plan.items,revision,ops}};
}

function jsonFile(file){
  return JSON.parse(fs.readFileSync(file==='-'?0:file,'utf8').replace(/^\uFEFF/,''));
}

function specification(arg){
  if(arg===undefined)return {};
  const inline=arg.trimStart().startsWith('{');
  const q=inline?JSON.parse(arg):jsonFile(arg);
  if(!q||Array.isArray(q)||typeof q!=='object')throw Error('规格应为 JSON 对象');
  if(typeof q.report==='string'){
    const dir=inline||arg==='-'?process.cwd():path.dirname(arg);
    q.report=jsonFile(path.resolve(dir,q.report));
  }
  return q;
}

export async function bindingFile(op,file,arg,...rest){
  const plan=op==='binding-plan';
  if(!file||file==='-'&&arg==='-'||rest.length!==(plan?1:0)||plan&&(!arg||!rest[0]||rest[0]==='-'))
    throw Error(bindingHelp.usage[plan?1:0]);
  const spec=specification(arg),model=jsonFile(file);
  if(!plan)return bindingBrief(model,spec);
  const {command,summary}=bindingPlan(model,spec),data=JSON.stringify(command)+'\n';
  fs.writeFileSync(rest[0],data,{flag:'wx'});
  return {...summary,output:rest[0],commandBytes:Buffer.byteLength(data)};
}
