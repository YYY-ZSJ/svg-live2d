import {documentSession} from './model.mjs';
import {sourceFingerprint} from './source-identity.mjs';
import {digestText} from './resource-digest.mjs';
import {exportSamples} from './export-media.mjs';
import {openExportFrame,pngBlob} from './export-frame.mjs';
import {sequenceZip} from './export-zip.mjs';
import {motionEventsBetween} from './motion-events.mjs';
import {writeSelection} from './workspace-selection.mjs';

const jsonBlob=v=>new Blob([JSON.stringify(v,null,2)],{type:'application/json'});
const jsonHash=v=>digestText(JSON.stringify(v));
const hex=bytes=>[...new Uint8Array(bytes)].map(b=>b.toString(16).padStart(2,'0')).join('');
let cachedModules;
export function replayIdentity(model) {
  const imports=document.querySelector('script[type="importmap"]')?.textContent;
  if(!imports)throw Error('当前页面缺少固定的 Studio 模块表');
  cachedModules??=digestText(imports);
  return {revision:model.revision,sourceFingerprint:sourceFingerprint(model),modelSha256:jsonHash(model),modulesSha256:cachedModules};
}

export function replaySession(model,spec){
  if(spec.schema!==1||!Array.isArray(spec.commands))throw Error('回放脚本需要 schema 1 和 commands 数组');
  const initial=replayIdentity(model);
  for(const [k,v] of Object.entries(spec.base??{})){
    if(!Object.hasOwn(initial,k)||initial[k]!==v)throw Error('回放基线不符 '+k);
  }
  const session=documentSession(structuredClone(model)),trace=[];
  for(const [i,cmd] of spec.commands.entries()){
    try{
      if(cmd.op==='selection.set'){
        if(cmd.expectRevision!=null&&cmd.expectRevision!==session.model.revision)throw Error('选区工程版本冲突');
        writeSelection(session.model,session.index,cmd);
      }else session.dispatch(cmd);
      trace.push({op:cmd.op,revision:session.model.revision,cursor:session.model.history.cursor});
    }catch(e){throw Error('回放命令 '+(i+1)+' '+cmd?.op+'：'+e.message);}
  }
  return {model:session.model,initial,trace,session};
}

export function replayTimeline(m,spec) {
  if(spec.times!==undefined&&spec.timeline!==undefined)throw Error('回放时刻和连续时间段只能指定一种');
  const duration=m.animation.duration,times=spec.times??exportSamples(duration,{fps:12,includeEnd:true,...spec.timeline});
  if(!Array.isArray(times)||!times.length||times.some(t=>!Number.isFinite(t)||t<0||t>duration))throw Error('回放样本时间在主轴范围以外');
  const windows=spec.eventWindows??[{from:0,to:duration,includeStart:true}];
  if(!Array.isArray(windows))throw Error('事件查询区间应为数组');
  return {times,events:windows.map(w=>({...w,hits:motionEventsBetween(m,w.from,w.to,{includeStart:w.includeStart??false})}))};
}

export async function replayTake(original,spec,progress=()=>{}) {
  spec=structuredClone(spec);
  const copy=replaySession(original,spec),{model}=copy,{times,events}=replayTimeline(model,spec);
  const views=spec.views??[{id:'full'}],images=sequenceZip();
  if(!Array.isArray(views)||!views.length||views.some(v=>typeof v?.id!=='string'||!v.id.trim())||new Set(views.map(v=>v.id)).size!==views.length)throw Error('回放视窗需要不同的名称');
  if(views.length*times.length+3>65535)throw Error('回放超过普通 ZIP 条目上限，请分段');
  const inspected=(spec.inspect??[]).map(id=>copy.session.inspect(id));
  const report={schema:1,base:copy.initial,result:replayIdentity(model),commandsSha256:jsonHash(spec.commands),trace:copy.trace,
    browser:{userAgent:navigator.userAgent,devicePixelRatio:window.devicePixelRatio},inspect:inspected,events,views:[]};
  let completed=0;
  for(const [j,region] of views.entries()){
    const frame=await openExportFrame(model,{...region,clipView:region.view!=null,readPixels:true});
    try{
      const v={id:region.id,view:frame.view,width:frame.width,height:frame.height,frames:[]};report.views.push(v);
      for(const [i,time] of times.entries()){
        const canvas=await frame.pixels(time),rgba=canvas.getContext('2d').getImageData(0,0,v.width,v.height).data;
        const name='view-'+(j+1)+'/frame-'+String(i+1).padStart(6,'0')+'.png',observation=frame.observe();
        v.frames.push({time,name,rgbaSha256:hex(await crypto.subtle.digest('SHA-256',rgba)),observationSha256:jsonHash(observation),observation});
        await images.add(name,await pngBlob(canvas));
        progress(++completed,times.length*views.length);
      }
    }finally{frame.close();}
  }
  await images.add('script.json',jsonBlob(spec));await images.add('observation.json',jsonBlob(report));
  if(spec.includeProject===true)await images.add('result.svgrig.json',jsonBlob(model));
  return {report,archive:images.finish()};
}
