import {nodePath,listSplice,setValue} from './change-data.mjs';
import {validNewId,assertCanRemove} from './vector-references.mjs';
import {registerView} from './view-registration.mjs';
import {copyViewSource,viewDigest} from './view-source.mjs';

const recordPath=['viewCorrections'];
const pair=v=>Array.isArray(v)&&v.length===2&&v.every(Number.isFinite)&&v[0]<v[1];
const objects=(m,key)=>m.rig[key]??[];
function append(model,path,list,value){
  return list?listSplice(model,path,list.length,0,[value]):setValue(model,path,[value]);
}
function findRegion(model,c) {
  const p=model.rig.parameters[c.parameter];
  if(!Object.hasOwn(model.rig.parameters,c.parameter)||!Number.isFinite(c.limit))throw Error('请指定已存在的角度参数和有限的新极限');
  const previous=(model.viewCorrections??[]).find(r=>r.parameter===c.parameter&&r.limit===c.limit);
  const baseRange=previous?.baseRange??[p.min,p.max];
  const edge=c.limit<baseRange[0]?baseRange[0]:c.limit>baseRange[1]?baseRange[1]:null;
  if(edge===null)throw Error('新视角需超出原有动作范围');
  return {p,baseRange,edge};
}
function create(model,index,c){
  const id=validNewId(index,c.id), parent=index.get(c.parent);
  if(!['g','svg'].includes(parent?.[0])||typeof c.note!=='string'||!c.note.trim())throw Error('请选择原稿父组，并记录所需显露部位和参考图的依据');
  if((model.viewCorrections??[]).some(r=>r.id===id))throw Error('已有同名视角修正');
  let pos=parent.length;
  if(c.before!=null){pos=parent.findIndex((n,i)=>i>=2&&n?.[1]?.id===c.before);if(pos<0)throw Error('绘制位置需要同一父组的现有子对象');}
  const {p,baseRange,edge}=findRegion(model,c);
  const mode=c.mode??'similarity',fit=registerView(c.pairs,mode);
  if(!Number.isFinite(c.maxError)||c.maxError<0||fit.max>c.maxError)throw Error('配准误差超过允许的父局部单位；最大偏差 '+fit.max.toFixed(5));
  const reserved=new Set(index.keys());reserved.add(id);
  const art=copyViewSource(reserved,c.reference,id+'-view',c.expectReferenceFingerprint);
  const root=['g',{id,display:'none',transform:'matrix('+fit.matrix.join(' ')+')'},art.node];
  const axis=[edge,c.limit].sort((a,b)=>a-b),form={id:id+'-fade',target:id,axes:[{parameter:c.parameter,keys:axis}],
    keys:[{at:[edge],value:{opacity:0}},{at:[c.limit],value:{opacity:1}}]};
  // The native master has a hidden supplement. Playback uses the regular slot and keyform evaluator.
  const slot={id:id+'-layer',active:'registered',choices:{registered:id}};
  const record={id,parent:c.parent,parameter:c.parameter,baseRange,edge,limit:c.limit,note:c.note.trim(),
    evidence:'author-supplied-local-view',reference:{name:c.reference.name,sha256:c.reference.sha256,view:c.reference.view,svg:c.reference.svg},
    referenceFingerprint:art.hash,mode,pairs:c.pairs,maxError:c.maxError,fit,objects:art.objects,form:form.id,slot:slot.id};
  return [listSplice(model,nodePath(model,c.parent),pos,0,[root]),
    setValue(model,['rig','parameters',c.parameter],{...p,min:Math.min(p.min,c.limit),max:Math.max(p.max,c.limit)}),
    append(model,['rig','forms'],model.rig.forms,form),append(model,['rig','slots'],model.rig.slots,slot),
    append(model,recordPath,model.viewCorrections,record)];
}
function remove(model,index,cmd){
  const records=model.viewCorrections??[],i=records.findIndex(r=>r.id===cmd.id);
  if(i<0)throw Error('找不到视角修正');
  const r=records[i],source=index.get(r.id),form=objects(model,'forms').findIndex(f=>f.id===r.form),slot=objects(model,'slots').findIndex(s=>s.id===r.slot);
  const rig={...model.rig,forms:objects(model,'forms').filter((_,j)=>j!==form),slots:objects(model,'slots').filter((_,j)=>j!==slot)};
  assertCanRemove({...model,rig},source);
  const p=rig.parameters[r.parameter],lower=r.limit<r.edge,bound=lower?'min':'max';
  const out=[],same=records.some((s,j)=>j!==i&&s.parameter===r.parameter&&s.limit===r.limit);
  if(!cmd.keepRange&&!same&&p[bound]===r.limit){
    const other=records.filter((s,j)=>j!==i&&s.parameter===r.parameter).map(s=>s.limit);
    const newBound=(lower?Math.min:Math.max)(r.edge,...other);
    if(lower?model.pose[r.parameter]<newBound:model.pose[r.parameter]>newBound)throw Error('当前姿态超出原范围，请回到原范围或保留角域');
    out.push(setValue(model,['rig','parameters',r.parameter,bound],newBound));
  }else if(!cmd.keepRange&&!same&&records.some((s,j)=>j!==i&&s.parameter===r.parameter&&s.edge===r.limit)){
    throw Error('后续视角依赖此角域，请先移除外侧修正或保留角域');
  }
  const path=nodePath(model,r.id);
  return [...out,listSplice(model,['rig','forms'],form,1),listSplice(model,['rig','slots'],slot,1),
    listSplice(model,path.slice(0,-1),path.at(-1),1),listSplice(model,recordPath,i,1)];
}
export function planViewCorrection(model,index,c){
  if(c.op==='view.apply')return create(model,index,c);
  if(c.op==='view.remove')return remove(model,index,c);
  return null;
}
export function validateViewCorrections(model,index,auditSources){
  const records=model.viewCorrections??[],ids=new Set();
  if(!Array.isArray(records))throw Error('额外视角记录格式无效');
  for(const r of records){
    const p=model.rig.parameters[r.parameter],root=index.get(r.id),parent=index.get(r.parent);
    if(ids.has(r.id)||!p||!pair(r.baseRange)||!r.baseRange.includes(r.edge)||!(r.limit<r.baseRange[0]||r.limit>r.baseRange[1])||r.limit<p.min||r.limit>p.max||
      !root||!parent?.slice(2).includes(root)||!r.note?.trim()||!objects(model,'forms').some(f=>f.id===r.form&&f.target===r.id)||
      !objects(model,'slots').some(s=>s.id===r.slot&&Object.values(s.choices).includes(r.id)))throw Error('视角补片的父组、参数、形状或显隐绑定需要修复 '+r.id);
    ids.add(r.id);
    if(auditSources&&(!r.reference||r.referenceFingerprint!==viewDigest(r.reference)))throw Error('保存的侧视原稿指纹不符 '+r.id);
  }
}
