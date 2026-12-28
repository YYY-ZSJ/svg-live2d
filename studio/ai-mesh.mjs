import {fields} from './ai-cues.mjs';
import {materialSamples,meshSkin,weightTimes} from './ai-weights-plan.mjs';
import {rounded} from './ai-weights-motion.mjs';
import {retopologySamples} from './retopology-motion.mjs';
import {measureRigParts,boundsFor,bindingMargin} from './ai-rig-targets.mjs';
import {cageBounds,extensionBounds} from './skin-extend.mjs';
import {regularCage} from './keyforms.mjs';
import {planRetopology} from './skin-retopology.mjs';
import {simplifyMesh} from './retopology-simplify.mjs';
import {sameMaterialPoint} from './material-transfer.mjs';

function extend(session,spec,emit){
  fields(spec,['id','extend'],'mesh');
  if(spec.extend!==true)throw Error('自动扩边用 mesh.extend:true');
  const skin=meshSkin(session.model,spec.id),part={id:skin.target};
  const {measured}=measureRigParts(session,[part]);
  const before=cageBounds(skin.mesh.vertices),art=boundsFor(part,measured,false);
  const local=measured.get(part.id).bounds;
  const bounds=extensionBounds(skin.mesh.vertices,local,bindingMargin(local));
  if(bounds)emit({op:'skin.topology',id:skin.id,action:'extend',bounds},'mesh');
  return {id:skin.id,extended:!!bounds,art,before,bounds:bounds??before};
}

function driftHint(model,cmd,spec,id,peak){
  if(!spec.simplify&&!cmd.preserveMotion)return '可用 mesh.preserveMotion:true 保留原边，点数会增加';
  if(!spec.simplify||id!==cmd.id)return '请检查分格与联动接缝';
  const old=model.rig.skins.find(s=>s.id===id).mesh,face=old.triangles[peak.oldFace];
  const point=face.find(i=>!cmd.mesh.vertices.some(p=>sameMaterialPoint(old.vertices[i],p)));
  return point===undefined?'请检查原面 '+peak.oldFace+' 周围的防翻与联动接缝':
    '可试用 mesh.keep:['+point+'] 保留原面 '+peak.oldFace+' 附近的分面并复查';
}

function motionCheck(session,cmd,report,spec){
  const {maxDrift,from,to,fps}=spec;
  if([maxDrift,from,to,fps].every(v=>v===undefined))return;
  if(maxDrift!==undefined&&(!Number.isFinite(maxDrift)||maxDrift<0))
    throw Object.assign(Error('网格动作限差需要非负画布距离'),{at:'mesh.maxDrift'});
  const times=weightTimes(session.model,spec,'mesh'),ids=new Set(report.map(r=>r.id));
  const draft=session.preview(cmd).model;
  const sample=retopologySamples(materialSamples(session.model,ids),materialSamples(draft,ids));
  let surfaces;
  for(const time of times)surfaces=sample(time);
  const summary={samples:times.length,parts:surfaces.length,folds:surfaces.reduce((n,r)=>n+r.folded,0)};
  if(spec.simplify){
    const bad=surfaces.find(r=>r.folded||r.unresolved);
    if(bad?.unresolved)throw Error(bad.id+' 减点后在 '+rounded(bad.unresolved.time)+' 秒面 '+bad.unresolved.face+' 的面积不足');
    if(bad)throw Error(bad.id+' 减点后在 '+rounded(bad.firstFold)+' 秒出现翻折');
  }
  const missing=surfaces.find(r=>r.incomplete||!r.peak);
  if(missing){
    const {time,parent,edgeOn}=missing.incomplete??{};
    const cause=parent?'父层 '+parent+' 有非线性变形':edgeOn?'绘片侧向投影退化':'没有共同材料面';
    if(maxDrift===undefined)return {...summary,incomplete:{id:missing.id,time,cause}};
    throw Object.assign(Error(missing.id+(time===undefined?' ':' 在 '+time+' 秒')+'无法核实画布偏移，'+cause),
      {at:'mesh.maxDrift',hint:'请检查相应姿态及父层，使用 see 对照画面'});
  }
  const {id,peak}=surfaces.reduce((a,b)=>a.peak.distance>=b.peak.distance?a:b);
  const distance=rounded(peak.distance),time=peak.time,material=peak.rest.map(rounded);
  if(maxDrift!==undefined&&peak.distance>maxDrift){
    const hint=driftHint(session.model,cmd,spec,id,peak);
    const value=distance>maxDrift?distance:peak.distance;
    throw Object.assign(Error(id+' 在 '+rounded(time)+' 秒材料点 ['+material+'] 偏移 '+value+' 个画布单位，超过 '+maxDrift),
      {at:'mesh.maxDrift',hint:'原画布位置 ['+peak.from.map(rounded)+']。'+hint});
  }
  return {...summary,id,time,distance,material,from:peak.from.map(rounded),to:peak.to.map(rounded)};
}

function replacement(old,seams,spec){
  if(spec.simplify!==undefined){
    if(spec.simplify!==true)throw Error('收回从属细分点用 mesh.simplify:true');
    if(spec.maxDrift===undefined)throw Object.assign(Error('减点需要指定画布位移限差'),
      {at:'mesh.maxDrift',hint:'例如 mesh.maxDrift:0.1，按作品画布单位调整'});
    return {mesh:simplifyMesh(old,seams,spec.keep),maxError:0};
  }
  if(!Array.isArray(spec.grid)||spec.grid.length!==2||spec.grid.some(n=>!Number.isInteger(n)||n<1||n>32))
    throw Error('mesh.grid 需要两个 1 到 32 的整数');
  const {preserveMotion=true,maxError}=spec;
  if(typeof preserveMotion!=='boolean')throw Error('preserveMotion 须为布尔值');
  const mesh=regularCage(...cageBounds(old.mesh.vertices),...spec.grid);
  return {mesh,preserveMotion,maxError};
}

function reduction(old,mesh,keep){
  const result={faces:[old.triangles.length,mesh.triangles.length],retained:mesh.refinements?.length??0};
  if(keep?.length)result.kept=keep.slice(0,6).map(i=>[i,mesh.vertices.findIndex(p=>sameMaterialPoint(old.vertices[i],p))]);
  return result;
}

export function planMesh(session,spec,emit){
  if(spec?.extend!==undefined)return extend(session,spec,emit);
  const options=spec?.simplify===undefined?['grid','preserveMotion','maxError']:['simplify','keep'];
  fields(spec,['id',...options,'maxDrift','from','to','fps'],'mesh');
  const {rig}=session.model,old=rig.skins?.find(s=>s.id===spec.id);
  if(!old?.mesh)throw Error('没有可迁移的网格 '+spec.id);
  try{
    const cmd={op:'skin.retopology',id:spec.id,...replacement(old,rig.sharedEdges,spec)};
    const {report}=planRetopology(session.model,session.index,cmd,{verifyRemoval:spec.simplify});
    const motion=motionCheck(session,cmd,report,spec);
    emit(cmd,'mesh');
    return {parts:report.length,...motion&&{motion},
      ...spec.simplify&&reduction(old.mesh,cmd.mesh,spec.keep),
      rows:report.slice(0,6).map(r=>({id:r.id,points:[r.oldCount,r.count],
        tracks:r.tracks.length,lost:r.dropped,maxOffsetError:r.maxOffsetError,maxWeightError:r.maxWeightError}))};
  }catch(error){
    if(spec.simplify!==undefined)error.at??='mesh.simplify';
    throw error;
  }
}
