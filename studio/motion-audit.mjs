import {at} from './geometry.mjs';
import {inverseSurfaceMap,posedSurfacePoint} from './exposure-mesh.mjs';
import {openExportFrame} from './export-frame.mjs';
import {replayIdentity,replaySession,replayTimeline} from './replay-take.mjs';

const nonnegative=n=>Number.isFinite(n)&&n>=0;
const pair=p=>Array.isArray(p)&&p.length===2&&p.every(Number.isFinite);
const ratioNoise=32*Number.EPSILON;
const dist=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
const six=m=>[m.a,m.b,m.c,m.d,m.e,m.f];

function validateProbe(p,index,bones){
  if(!p||typeof p!=='object')throw Error('接触端需要源 SVG 点、骨局部点或原图坐标');
  if(Object.keys(p).length===1&&pair(p.world))return;
  if(Object.keys(p).length!==2||!pair(p.point)||!(p.target&&index.has(p.target)||p.bone&&bones.has(p.bone)))throw Error('接触端引用的对象、骨或局部点无效');
}

function settings(model,index,audit){
  const tolerance=audit?.tolerance??.25,contacts=audit?.contacts??[];
  if(!nonnegative(tolerance)||!Array.isArray(contacts))throw Error('运动检查需要非负 SVG 长度容差和接触列表');
  const ids=new Set(),bones=new Set((model.rig.bones??[]).map(b=>b.id));
  for(const c of contacts){
    if(typeof c?.id!=='string'||!c.id.trim()||ids.has(c.id)||!nonnegative(c.tolerance??tolerance))throw Error('接触名重复或容差无效');
    validateProbe(c.a,index,bones);validateProbe(c.b,index,bones);ids.add(c.id);
  }
  const rig=model.rig,targets=new Set([...(rig.forms??[]),...(rig.skins??[]),...(rig.physics??[]),...(rig.curves??[])].map(r=>r.target));
  return {tolerance,contacts,targets};
}

function probe(p,svg,r,maps){
  if(p.world)return [...p.world];
  if(p.bone)return at(r.bones[p.bone],p.point);
  const node=svg.getElementById(p.target);
  if(!node?.getScreenCTM)throw Error('目标缺少绘制坐标 '+p.target);
  const surfaces=[];
  for(let el=node;el&&el!==svg;el=el.parentElement)if(maps[el.id]&&!r.meshes[el.id].affine)surfaces.push(el);
  if(surfaces.length>1)throw Error('多层非线性绘制实例需要单独的材料映射 '+p.target);
  if(surfaces.length){
    const material=surfaces[0],pinned=material===node?p.point:
      at(six(material.getScreenCTM().inverse().multiply(node.getScreenCTM())),p.point);
    return posedSurfacePoint(maps[material.id],pinned);
  }
  return at(six(svg.getScreenCTM().inverse().multiply(node.getScreenCTM())),p.point);
}

function modelFindings(r,svg,{targets,tolerance}){
  const issues=[],maps=Object.create(null);
  for(const [id,ik] of Object.entries(r.ik)){
    if(ik.final.error<=tolerance)continue;
    const increased=ik.final.error>ik.atSolve.error+tolerance&&ik.changedBy.length>0;
    issues.push({code:increased?'ik-after-constraint':'ik-residual',id,error:ik.final.error,unit:'svg',
      atSolve:ik.atSolve,final:ik.final,changedBy:ik.changedBy});
  }
  for(const [id,mesh] of Object.entries(r.meshes)){
    const map=mesh.surfaceMap;maps[id]=map;
    const folds=r.foldDetails[id]??[];
    if(folds.length){issues.push({code:'mesh-fold',id,error:Math.max(...folds.map(f=>Math.max(0,-f.areaRatio))),unit:'areaRatio',faces:folds});continue;}
    if(!mesh.affine)try{inverseSurfaceMap(map);}catch(e){issues.push({code:'mesh-inverse',id,reason:e.message,unit:null,error:null});}
  }
  const root=svg.getScreenCTM().inverse();
  for(const id of targets){
    if(maps[id])continue;
    const node=svg.getElementById(id),m=root.multiply(node.getScreenCTM());
    const norm=Math.max(Math.abs(m.a),Math.abs(m.b),Math.abs(m.c),Math.abs(m.d)),determinant=m.a*m.d-m.b*m.c;
    if(!Number.isFinite(determinant)||Math.abs(determinant)<=ratioNoise*norm*norm){
      issues.push({code:'singular-surface',id,determinant,error:null,unit:null});
    }
  }
  return {maps,issues};
}

function auditFrame(frame,t,options){
  const pose=frame.render(t,undefined,true),r=pose.modeling,svg=frame.svg;
  const {issues,maps}=modelFindings(r,svg,options),contacts=[];
  for(const c of options.contacts){
    const limit=c.tolerance??options.tolerance;
    try{
      const a=probe(c.a,svg,r,maps),b=probe(c.b,svg,r,maps);
      if(!pair(a)||!pair(b))throw Error('目标坐标无有限解');
      const error=dist(a,b);contacts.push({id:c.id,a,b,error});
      if(error>limit)issues.push({code:'contact-gap',id:c.id,error,unit:'svg',a,b,limit,source:[c.a,c.b]});
    }catch(e){issues.push({code:'contact-unmeasurable',id:c.id,reason:e.message,error:null,unit:null,source:[c.a,c.b]});}
  }
  return {time:t,pose:pose.pose,contacts,issues};
}

export async function auditMotion(original,spec,progress=()=>{}){
  const {model,session,initial,trace}=replaySession(original,structuredClone(spec));
  const options=settings(model,session.index,spec.audit),{times}=replayTimeline(model,spec);
  const captures=[],peaks=new Map();let frame;
  try{
    for(const [i,t] of times.entries()){
      frame??=await openExportFrame(model,spec.views?.[0]??{});
      let record;
      try{record=auditFrame(frame,t,options);}
      catch(e){record={time:t,contacts:[],issues:[{code:'evaluation-failed',id:'runtime',reason:e.message,error:null,unit:null}]};frame.close();frame=null;}
      captures.push(record);
      for(const issue of record.issues){
        const key=JSON.stringify([issue.code,issue.id]),p=peaks.get(key);
        if(!p)peaks.set(key,{code:issue.code,id:issue.id,firstTime:t,peakTime:t,peakError:issue.error,unit:issue.unit,sampleCount:1});
        else{p.sampleCount++;if(issue.error>p.peakError){p.peakError=issue.error;p.peakTime=t;}}
      }
      progress(i+1,times.length);
    }
  }finally{frame?.close();}
  return {schema:1,base:initial,result:replayIdentity(model),trace,tolerance:options.tolerance,
    passed:peaks.size===0,summary:[...peaks.values()],frames:captures};
}
