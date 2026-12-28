import {contactPlan,probePoint} from './audit-contacts.mjs';
import {at} from './geometry.mjs';
import {measurePair,supportTimes} from './audit-support.mjs';
import {inverseSurfaceMap} from './exposure-mesh.mjs';
import {materialSpace,project} from './material-space.mjs';
import {exportSize,openExportFrame} from './export-frame.mjs';
import {bindLids} from './audit-lid.mjs';
import {watchPlan,watchFrame,watchSummary} from './audit-visibility.mjs';
import {replayIdentity,replaySession,replayTimeline} from './replay-take.mjs';

const ratioNoise=32*Number.EPSILON;
const dist=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);

function settings(model,index,audit){
  const {tolerance,contacts}=contactPlan(audit,index,model);
  const rig=model.rig,targets=new Set([...(rig.forms??[]),...(rig.skins??[]),...(rig.physics??[]),...(rig.curves??[])].map(r=>r.target));
  if(audit?.rendering!==undefined&&typeof audit.rendering!=='boolean')throw Error('rendering 需要布尔值');
  return {tolerance,contacts,targets,rests:new Map(),rendering:audit?.rendering?Object.create(null):undefined};
}

function probe(p,svg,r){
  if(p.world)return [...p.world];
  if(p.bone)return at(r.bones[p.bone],p.point);
  const node=svg.getElementById(p.target);
  if(!node?.getScreenCTM)throw Error('目标缺少绘制坐标 '+p.target);
  const view=materialSpace(svg,node,r);
  return project(svg.getScreenCTM().inverse(),view.screen(p.point));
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
  return issues;
}

// Count geometry evaluated by the renderer, independent of final pixel visibility.
// Frame indices keep identical draws compact without filling in failed or missing frames.
function recordDraws(rendering,meshes,i){
  for(const [id,m] of Object.entries(meshes)){
    const draw={triangles:m.triangles,...(m.rendering??{method:m.affine?'source-affine':'svg-sampling'})};
    if(m.sampledFaces!==undefined)draw.sampledFaces=m.sampledFaces;
    const runs=rendering[id]??=[],previous=runs.at(-1);
    if(previous?.to===i-1&&JSON.stringify(previous.draw)===JSON.stringify(draw))previous.to=i;
    else runs.push({from:i,to:i,draw});
  }
}

function auditFrame(frame,t,options,i){
  const pose=frame.render(t,undefined,true),r=pose.modeling,svg=frame.svg;
  const issues=modelFindings(r,svg,options),contacts=[];
  for(const c of options.contacts){
    const limit=c.tolerance??options.tolerance;
    try{
      const pair=measurePair(c,t,options.rests,point=>probe(point,svg,r));
      if(!pair)continue;
      const {a,b,code,since}=pair;
      if(!probePoint(a)||!probePoint(b))throw Error('目标坐标无有限解');
      const error=dist(a,b),row={id:c.id,a,b,error,...since!==undefined&&{since}};
      contacts.push(row);
      if(error>limit)issues.push({code,...row,unit:'svg',limit,source:[c.a,c.b]});
    }catch(e){issues.push({code:'contact-unmeasurable',id:c.id,reason:e.message,error:null,unit:null,source:[c.a,c.b]});}
  }
  if(options.rendering)recordDraws(options.rendering,r.meshes,i);
  return {time:t,pose:pose.pose,contacts,issues};
}

export async function auditMotion(original,spec,progress=()=>{}){
  const {model,session,initial,trace}=replaySession(original,structuredClone(spec));
  const options=settings(model,session.index,spec.audit);
  const times=supportTimes(replayTimeline(model,spec).times,options.contacts);
  const watch=watchPlan(spec.audit?.watch,session.index,model);
  const lids=watch?.lid&&bindLids(watch,session.index,model);
  const region=spec.views?.[0];
  const view={...region,clipView:region?.view!=null,...watch&&{readPixels:true}};
  if(watch?.pixels)[view.width,view.height]=watch.pixels;
  const captures=[],peaks=new Map();let frame;
  try{
    for(const [i,t] of times.entries()){
      frame??=await openExportFrame(model,view);
      let record;
      try{record=auditFrame(frame,t,options,i);}
      catch(e){record={time:t,contacts:[],issues:[{code:'evaluation-failed',id:'runtime',reason:e.message,error:null,unit:null}]};frame.close();frame=null;}
      if(watch&&frame)try{await watchFrame(frame,watch,record,lids);}
      catch(e){record.issues.push({code:'visibility-failed',id:'drawing',reason:e.message,error:null,unit:null});}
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
    passed:peaks.size===0,summary:[...peaks.values()],frames:captures,...options.rendering&&{rendering:options.rendering},
    ...watch&&{watch:watchSummary(watch,captures,exportSize(model,view))}};
}
