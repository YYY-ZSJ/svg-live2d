import {bindingCatalog,selection} from './binding-candidates.mjs';
import {layoutGeometry} from './vector-layout-geometry.mjs';
import {documentSession} from './model.mjs';
import {readPsdLayers} from './psd-images.mjs';
import {newPsdProject} from './psd-panel.mjs';
import {psdPlan} from './psd-plan.mjs';
import {psdSample,psdSheet} from './psd-preview.mjs';

const edits=['keep','remap','geometry','order','style'];
const filters=['region','inside','ids','bound','owner','q','cursor','limit','status'];
const changes=['added','changed','missing','kept'];
const strings=a=>Array.isArray(a)&&a.every(v=>typeof v==='string'&&v.length);
const object=a=>a!==null&&typeof a==='object'&&!Array.isArray(a);

function validate(q,updating){
  if(!object(q))throw Error('筛选条件需要 JSON 对象');
  for(const k of Object.keys(q)){
    if(filters.includes(k))continue;
    if(!edits.includes(k))throw Error('未知 PSD 选项 '+k);
    if(!updating)throw Error(k+' 只用于 --base 改稿');
    const valid=k==='keep'?strings(q.keep):k==='remap'?object(q.remap)&&strings(Object.values(q.remap)):typeof q[k]==='boolean';
    if(!valid)throw Error('错误的 PSD 改稿选项 '+k);
  }
  if(q.ids!==undefined&&!strings(q.ids))throw Error('ids 需要图层 ID 数组');
  if(q.owner!==undefined&&typeof q.owner!=='string')throw Error('owner 需要组 ID');
  if(q.status!==undefined&&![...changes,'same'].includes(q.status))throw Error('status 可用 added changed missing kept same');
  if(!Number.isSafeInteger(q.limit)||q.limit<1||q.limit>24||!Number.isSafeInteger(q.cursor)||q.cursor<0)
    throw Error('limit 为 1–24，cursor 为非负整数');
  selection(q);
}

async function readModel(file){
  const model=JSON.parse(await file.text());
  const session=documentSession(model);
  if(!session.index.get('psd')?.[1]['data-psd-key'])throw Error('需要含 PSD 图层的 Studio 工程');
  return model;
}

async function draft(files,isPsd,q,compare){
  if(!isPsd)return {model:await readModel(files[0])};
  const doc=await readPsdLayers(files[0],window.agPsd);
  if(!files[1])return newPsdProject(files[0].name,doc);
  const model=await readModel(files[1]);
  const {command,report}=psdPlan(model,doc,q);
  const before=compare?structuredClone(model):undefined;
  if(command.commands.length)documentSession(model).dispatch(command);
  return {model,report,before};
}

function ancestors(item){
  const ids=[];
  let hidden=false;
  for(let n=item;n;n=n.ancestor){
    if(n!==item&&n.id)ids.push(n.id);
    hidden ||= n.node[1].display==='none';
  }
  return {ids,hidden};
}

async function inspect(model,report,q,draw){
  const {bindings,index}=bindingCatalog(model);
  const {entries}=layoutGeometry(model,index,{includeHidden:true});
  const statuses=new Map();
  for(const status of changes)for(const text of report?.[status]??[])statuses.set(text.split(' · ')[0],status);
  const matches=selection({...q,owner:undefined,region:undefined,inside:undefined});
  const overlaps=selection({region:q.region,inside:q.inside}),possible=selection({region:q.region});
  const wanted=q.ids&&new Set(q.ids),tiles=[],rows=[];
  let total=0;
  for(const [id,item] of entries){
    const [tag,attrs]=item.node;
    if(!attrs['data-psd-key']||!['path','image'].includes(tag)||wanted&&!wanted.has(id))continue;
    wanted?.delete(id);
    const label=attrs['data-layer-name']??id,{ids,hidden}=ancestors(item),owner=ids[0];
    if(q.owner&&!ids.includes(q.owner))continue;
    const status=statuses.get(id)??ids.map(g=>statuses.get(g)).find(s=>s==='kept')??'same';
    const bound=bindings.has(id);
    if(!matches({id,owner,kind:tag,status,bound,targets:[label]}))continue;
    if(q.region&&item.bounds&&!possible(item))continue;
    const onPage=total>=q.cursor&&rows.length<q.limit;
    if(!q.region&&!onPage){total++;continue;}
    const {card,type,bounds,approximate}=await psdSample(model,item,draw&&onPage);
    if(!overlaps({bounds}))continue;
    total++;
    if(!onPage)continue;
    const flags=[type];
    if(id!==attrs['data-psd-key'])flags.push('来源 '+attrs['data-psd-key']);
    if(hidden)flags.push('隐藏');
    if(bound)flags.push('绑定');
    if(id.startsWith('cut-'))flags.push('组蒙版');
    if(ids.some(g=>g.startsWith('clip-')))flags.push('剪贴组');
    if(approximate||item.error)flags.push('范围待核');
    if(report)flags.push(status);
    const box=bounds?.map(v=>Math.round(v*100)/100);
    rows.push([total,id,owner,label,box,flags.join('/')]);
    if(draw)tiles.push({number:total,card,id,label,flags,owner,box});
  }
  if(wanted?.size)throw Error('找不到 PSD 像素或路径层 '+[...wanted][0]);
  const end=q.cursor+rows.length;
  return {tiles,summary:{total,next:end<total?end:undefined,cols:'n id parent label [l,t,r,b] flags',rows}};
}

export async function psdReview(files,{isPsd,spec,draw}){
  const q={cursor:0,limit:8,...spec};
  validate(q,isPsd&&files.length===2);
  const {model,report,before}=await draft(files,isPsd,q,draw);
  const {tiles,summary}=await inspect(model,report,q,draw);
  if(draw)await psdSheet(model,before,q.region,tiles);
  const counts=report&&Object.fromEntries(Object.entries(report).map(([k,rows])=>[k,rows.length]));
  const result={ok:true,revision:model.revision,view:model.view,counts,...summary};
  if(report?.warnings.length)result.warnings=report.warnings.slice(0,3);
  return {model,result,details:{...result,report}};
}
