import {nodePath} from './change-data.mjs';
import {digestText} from './resource-digest.mjs';
import {sourceFingerprint} from './source-identity.mjs';

const method='paired-visible-shoe-islands/1';
const directions=['left','right'];
const point=p=>Array.isArray(p)&&p.length===2&&p.every(Number.isFinite);
// Native atan2/hypot may differ by an ulp across browser and Node engines.
const authored=v=>Number(v.toPrecision(14));

export function footDrawingScopes(model,part){
  if(part?.targets?.length!==1)return [];
  const [source]=part.targets,path=nodePath(model,source).slice(2),groups=[];
  let node=model.source.svg;
  for(const at of path){
    if(node[0]==='g'&&node[1].id)groups.unshift(node[1].id);
    node=node[at];
  }
  return [source,...groups];
}

export function bindFootRegions(model,cmd){
  const part=model.structure?.parts.find(p=>p.id===cmd.id),review=part?.footwearReview,candidate=review?.bilateral;
  if(!part||part.status==='rejected'||part.kind!=='accessory'||review?.decision!=='shoe'||review.sideReason!=='both-sides-in-source-paint'||
     candidate?.method!==method||candidate.status!=='candidate'||candidate.space!=='svg-rest-user')throw Error('当前部件缺少可采用的双侧鞋区候选');
  const fingerprint=sourceFingerprint(model);
  if(candidate.sourceFingerprint!==fingerprint||model.structure.sourceFingerprint!==fingerprint)throw Error('鞋区、源画或画幅已有变更，请重新复核');
  const scopes=footDrawingScopes(model,part),source=scopes[0],target=cmd.target??source;
  if(!scopes.includes(target))throw Error('请选择原鞋面或包含它的源绘图组');
  const roots=cmd.roots??{};
  if(typeof roots!=='object'||Array.isArray(roots)||Object.entries(roots).some(([side,xy])=>!directions.includes(side)||!point(xy)))throw Error('踝点修正需要各侧在 SVG 静止坐标中的两个有限数值');
  if(typeof cmd.note!=='string'||!cmd.note.trim())throw Error('请记录对鞋区、踝点和叠绘范围的复核意见');
  const base='feet-'+digestText(JSON.stringify([part.id,target])).slice(0,16),fixedBone=base+'-fixed';
  if((model.rig.skins??[]).some(s=>s.id===base||s.target===target))throw Error('目标已有蒙皮，请在蒙皮面板编辑，或先解除原绑定');
  const ids=[fixedBone,...directions.map(s=>base+'-'+s)];
  if((model.rig.bones??[]).some(b=>ids.includes(b.id))||ids.some(id=>Object.hasOwn(model.rig.parameters,id)))throw Error('同名鞋部控制已存在，请先检查既有控制');
  if(!Array.isArray(candidate.regions)||candidate.regions.length!==2)throw Error('需两侧独立鞋区和静止坐标证据');
  const commands=[{op:'skeleton.set',value:{id:fixedBone,x:0,y:0,length:1,angle:0}}],regions=[];
  for(const side of directions){
    const r=candidate.regions.find(c=>c.side===side);
    if(!point(r?.root)||!point(r.tip)||!Number.isSafeInteger(r.sourcePixels)||r.sourcePixels<=0||
       !Number.isFinite(r.viewAgreement)||r.viewAgreement<=0||r.viewAgreement>1)throw Error('鞋面缺少可核对的踝点、可见像素或侧别证据');
    const root=roots[side]??r.root,[x,y]=root,dx=r.tip[0]-x,dy=r.tip[1]-y,length=Math.hypot(dx,dy),bone=base+'-'+side;
    if(!length)throw Error('踝点与鞋面中心重合');
    const evidence={basis:method,sourceFingerprint:fingerprint,part:part.id,source,target,side,axis:[root,r.tip],
      sourcePixels:r.sourcePixels,viewAgreement:r.viewAgreement,scope:target===source?'source-paint':'reviewed-ancestor-group',note:cmd.note.trim()};
    if(r.rootReview)Object.assign(evidence,{axisBasis:'reviewed-rest-joint',jointReview:structuredClone(r.rootReview)});
    if(roots[side])Object.assign(evidence,{axisBasis:'reviewed-ankle',[r.rootReview?'priorReviewedRoot':'predictedRoot']:r.root});
    commands.push({op:'param.set',id:bone,value:{label:side==='left'?'左脚':'右脚',min:-6,max:6,unit:'°'},initial:0},
      {op:'skeleton.set',value:{id:bone,parent:fixedBone,x,y,length:authored(length),angle:authored(Math.atan2(dy,dx)*180/Math.PI),drivers:{angle:[{parameter:bone,gain:1}]},evidence}});
    regions.push({bone,box:r.box,margin:r.margin});
  }
  commands.push({op:'skin.bindRegions',id:base,target,fixedBone,regions,expectSourceFingerprint:fingerprint,note:cmd.note});
  return commands;
}
