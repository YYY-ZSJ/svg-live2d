import {setValue} from './change-data.mjs';
import {svgStructure} from './structure-svg.mjs';

const supported=new Set(['skin','body','face','hair','strand','clothing','accessory','unknown','background']);
const interval=a=>Array.isArray(a)&&a.length===4&&a.every(Number.isFinite)&&a[0]<=a[2]&&a[1]<=a[3];
export function checkStructure(model,index) {
  const s=model.structure;if(!s)return;
  if(s.schema!==1||s.space!=='svg-rest-user'||s.sourceHash!==model.source.sha256||!Array.isArray(s.parts))throw Error('结构数据版本、坐标或原图不符');
  const ids=new Set();
  for(const p of s.parts){
    if(typeof p.id!=='string'||!p.id||ids.has(p.id)||!supported.has(p.kind)||!['unknown','candidate','confirmed','rejected'].includes(p.status))throw Error('部件身份或状态无效 '+p.id);
    ids.add(p.id);
    if(!Array.isArray(p.targets)||!p.targets.length||!Array.isArray(p.visible?.targets)||!Array.isArray(p.completion?.targets)||
      ![...p.targets,...p.visible.targets,...p.completion.targets].every(id=>index.has(id)))throw Error('部件引用的 SVG 对象丢失 '+p.id);
    if(p.bounds&&!interval(p.bounds))throw Error('部件范围无效 '+p.id);
    if(!Array.isArray(p.evidence)||!Number.isFinite(p.confidence)||p.confidence<0||p.confidence>1)throw Error('缺少部件归属依据 '+p.id);
  }
  const byId=new Map(s.parts.map(p=>[p.id,p]));
  for(const p of s.parts){
    const seen=new Set([p.id]);let parent=p.owner;
    while(parent!=null){if(seen.has(parent)||!ids.has(parent))throw Error('逻辑归属引用无效 '+p.id);seen.add(parent);parent=byId.get(parent).owner;}
  }
  for(const c of s.connections??[]) if(!ids.has(c.part)||(c.owner!=null&&!ids.has(c.owner)))throw Error('连接缺少部件');
}
export function planStructure(model,index,cmd) {
  if(cmd.op==='structure.analyze'||cmd.op==='structure.import') {
    const next=cmd.op==='structure.analyze'?svgStructure(model):structuredClone(cmd.value);
    if(next.sourceHash!==model.source.sha256 || next.sourceRevision!==model.revision)throw Error('结构候选的输入工程已变更，请重新分析');
    const confirmed=new Map((model.structure?.parts??[]).filter(p=>['confirmed','rejected'].includes(p.status)).map(p=>[p.id,p]));
    next.parts=next.parts.map(p=>{
      const old=confirmed.get(p.id);
      if(!old||old.targets.join('\n')!==p.targets.join('\n'))return p;
      return {...p,...old,latestInference:{kind:p.kind,confidence:p.confidence,evidence:p.evidence}};
    });
    return [setValue(model,['structure'],next)];
  }
  if(cmd.op!=='structure.confirm'&&cmd.op!=='structure.reject')return null;
  const parts=model.structure?.parts??[],i=parts.findIndex(p=>p.id===cmd.id);
  if(i<0)throw Error('找不到候选部件 '+cmd.id);
  const old=parts[i], value=cmd.value??{}, allowed=['kind','owner','targets','axis','completion','bounds','visible'];
  if(Object.keys(value).some(k=>!allowed.includes(k)))throw Error('未识别的局部确认字段');
  const inference=old.inference??{kind:old.kind,confidence:old.confidence,evidence:old.evidence};
  const record={...old,...structuredClone(value),inference,status:cmd.op==='structure.confirm'?'confirmed':'rejected',confirmation:{source:'local-review',note:String(cmd.note??''),revision:model.revision}};
  return [setValue(model,['structure','parts',i],record)];
}
// Generated proposals are ordinary document commands. Preview, batch commit and undo use the same path.
export function bindingProposal(model,cmd) {
  const part=model.structure?.parts.find(p=>p.id===cmd.id);
  if(!part||part.status==='rejected'||part.kind==='unknown'||part.kind==='background')throw Error('请先确认该部件的可动归属');
  const axis=part.axis??(part.bounds&&{root:[(part.bounds[0]+part.bounds[2])/2,part.bounds[1]],tip:[(part.bounds[0]+part.bounds[2])/2,part.bounds[3]],basis:'extent-hypothesis'});
  if(!axis)throw Error('缺少几何依据，局部确认中可指定 axis.root 和 axis.tip');
  const [x,y]=axis.root, length=Math.hypot(axis.tip[0]-x,axis.tip[1]-y);
  if(!Number.isFinite(length)||length<=0)throw Error('轴线长度无效');
  const id='auto/'+part.id, param=cmd.parameter??'motion', commands=[];
  if(!Object.hasOwn(model.rig.parameters,param))commands.push({op:'param.set',id:param,value:{min:-20,max:20,label:param,unit:'°'},initial:0});
  commands.push({op:'skeleton.set',value:{id,parent:null,x,y,angle:Math.atan2(axis.tip[1]-y,axis.tip[0]-x)*180/Math.PI,length,drivers:{angle:[{parameter:param,gain:cmd.gain??1}]},evidence:axis.basis}});
  for(const target of part.targets)commands.push({op:'skin.set',value:{id:id+'/'+target,target,weights:{[id]:1},evidence:part.status}});
  return commands;
}
