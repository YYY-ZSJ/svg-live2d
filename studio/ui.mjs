import {attachmentQueries} from './runtime-queries.mjs';
import {addParameterFilter} from './parameter-filter.mjs';
import {documentSession,pointsOf,svgXml,checkedPose} from './model.mjs';
import {mountDrawing} from './runtime.mjs';
import {connectLive,requestCommand} from './live-client.mjs';
import {playbackTime,sampleAuthoredMotion} from './motion-runtime.mjs';
import {openingTime} from './opening-position.mjs';
import {timelinePlayback} from './timeline-playback.mjs';
import {motionEventsBetween} from './motion-events.mjs';
import {keyPreviewTime} from './control-key.mjs';
import {propertiesAt} from './property-tracks.mjs';
import {physicsAt} from './dynamics.mjs';
import {readSelection,writeSelection} from './workspace-selection.mjs';
import {installWorkspaceKeys,workspaceIndicator} from './workspace-input.mjs';
import {boxSelection} from './vector-selection.mjs';
import {pinPlan} from './structure-pin.mjs';
import {poseAxis} from './structure-pose-axis.mjs';
import {inspectStructure} from './structure-inspection.mjs';
import {capabilities} from './capabilities.mjs';
import {measureFrames} from './frame-performance.mjs';
import {playbackRenderer} from './playback-renderer.mjs';
import {svgSupport} from './svg-support.mjs';
import {layerBrowser,mountLayerDrawer} from './layer-tree.mjs';
import {exportMedia} from './export-media.mjs';
import {auditMotion} from './motion-audit.mjs';
import {replayIdentity,replayTake} from './replay-take.mjs';
import {reviewClock} from './review-clock.mjs';
import {referenceArtwork} from './review-reference.mjs';
import {effectiveStyle} from './vector-style.mjs';
import {mountPosedPathHandle,nearestPosedEndpoint,pointSpace} from './posed-path-handle.mjs';
import {clipContourCandidates,clipLocalMap} from './clip-instance.mjs';
import {pickedSource} from './skin-surface.mjs';
import {stageHits,recordParts} from './stage-hit.mjs';
import {performanceAudio} from './performance-audio.mjs';
import {inspectSourceStrokes} from './source-stroke.mjs';
import {readProjectFile} from './import-browser.mjs';
import {resourceInfo} from './resource-commands.mjs';
import {forecastView} from './view-forecast.mjs';
import {analyzeExposure} from './exposure.mjs';

const $=id=>document.getElementById(id);
const editor=document.body.dataset.mode==='editor';
const openingOptions=new URLSearchParams(location.search);
const parts=openingOptions.get('trace')==='parts'?new WeakMap():null;
const {editorAI,editorPanels,mountProjectEntry,offlineRecovery,previousLiveProject,mountRecoveryPanel,mountToolSearch,mountViewport,selectionBounds}=editor?await import('studio/editor-tools.mjs'):{};
const currentCapabilities=op=>capabilities(document.body.dataset.live==='true'?'live':document.body.dataset.mode,op);
const recovery=editor&&document.body.dataset.live!=='true'?offlineRecovery(location.pathname):null;
let session,drawing,selected,pointIndex=0,time=0,mode='pose',showHandle=false,report;
let sendLive,draftModel,displayOptions,displayPose;
const panels=[];
const refreshPanels=()=>panels.forEach(refresh=>refresh());
const notify=text=>{$('msg').textContent=text;};
const indicator=workspaceIndicator($('viewLabel'));
const stageHandle=editor&&mountPosedPathHandle({handle:$('handle'),button:$('editMode'),commit:dispatch,select:(id,i)=>setSelection([id],i),notify,
  fields:([x,y])=>{$('px').value=+x.toFixed(4);$('py').value=+y.toFixed(4);}});
const voice=performanceAudio(notify);
const transport=timelinePlayback({voice,seek,pause,notify});
const accelerator=playbackRenderer({button:$('accelerate'),host:$('playbackCanvas'),model:()=>draftModel??session.model,notify,
  requested:openingOptions.get('render')==='webgl'});
const review=reviewClock();
const assessment={begin(opts){review.begin(opts);review.opened(session.model,'already-open');return review.read();},change:(action,note)=>review.change(action,note,session.model),read:review.read,
  referenceView:(reference,png)=>referenceArtwork(reference,png,session.model.source.sha256)};
const layerView=layerBrowser({list:$('layerList'),count:$('layerCount'),search:$('search'),model:()=>session.model,selection:getSelection,pick,onError:notify});
const safe=fn=>(...args)=>{try{const result=fn(...args);return result?.catch?result.catch(e=>notify(e.message)):result;}catch(e){notify(e.message);}};
function saveAs(name,data,type) {
  const url=URL.createObjectURL(new Blob([data],{type})),a=document.createElement('a');
  a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
function showMode(){
  if(draftModel)return indicator.mode(transport.playing?'草案播放':'草案预览');
  if(transport.playing)return indicator.mode(transport.onTimeline?'动画播放':'片段试听');
  if(displayOptions?.clipPreview)return indicator.mode('片段试摆 · '+displayOptions.clipPreview);
  if(displayOptions?.previewPose)return indicator.mode('姿态预览');
  indicator.mode(mode==='animation'?'动画暂停':editor?'姿态编辑':'角色姿态');
}
function stopPlayback(){
  transport.stop();
  $('play').textContent='▶';$('play').setAttribute('aria-label','播放');showMode();
}
function pause(){
  const wasPlaying=transport.playing;stopPlayback();
  if(accelerator.hide())display(displayPose,displayOptions);
  else if(wasPlaying&&showHandle)updateHandle();
}
function display(p,options,accelerate=false) {
  const preview=accelerate&&accelerator.frame(p,options);
  if(!preview)accelerator.hide();
  report=preview||drawing.draw(p,options);
  displayPose=p;displayOptions=options;showMode();
  $('time').value=time;$('current').textContent=time.toFixed(2);
  for(const [name,value] of Object.entries(report.pose)) {
    const field=$('param-'+name);
    if(field){
      const digits=Math.min(6,Math.max(1,Math.ceil(-Math.log10(Number(field.step)))));
      field.value=value;$('out-'+name).value=value.toFixed(digits)+((draftModel??session.model).rig.parameters[name]?.unit??'');
    }
  }
  updateHandle();panels.forEach(panel=>panel.observe?.(report));return report;
}
function seek(seconds,accelerate=transport.playing) {
  const m=draftModel??session.model,d=m.animation.duration;
  if(!Number.isFinite(seconds)) throw Error('时间必须为数值');
  time=Math.max(0,Math.min(d,seconds));mode='animation';
  return display(sampleAuthoredMotion(m,time),{time,animation:true},accelerate);
}
function drawClip(m,id,local,quick,values){
  const live=[{clip:id,local,weight:1,mode:'override'}];
  const isolated={...m,animation:{...m.animation,tracks:{},layers:[]}};
  const pose=sampleAuthoredMotion(isolated,0,live);
  if(values)Object.assign(pose,checkedPose(m.rig,values));
  return display(pose,{live,clipPreview:id,sequenceTime:local},quick);
}
function prepareScrub(owner,quick){
  if(owner!==(draftModel??session.model))throw Error('请先结束草案预览');
  if(quick){if(transport.playing)stopPlayback();}else pause();
}
function posePanel(owner,values,quick=false){
  prepareScrub(owner,quick);
  return display({...owner.pose,...checkedPose(owner.rig,values)},{previewPose:true},quick);
}
function seekClip(id,local,quick=false,values,owner=session.model){
  prepareScrub(owner,quick);
  const clip=owner.animation.clips?.find(c=>c.id===id);
  return drawClip(owner,id,clip?keyPreviewTime(owner,local,clip):local,quick,values);
}
function auditionClip(owner,id,from,until,onFrame){
  if(owner!==(draftModel??session.model))throw Error('请先结束草案预览');
  const clip=owner.animation.clips?.find(c=>c.id===id);
  if(!clip)throw Error('请先选择片段');
  pause();
  transport.audition(owner,clip,from,until,t=>{drawClip(owner,id,t,true);onFrame?.(t);});
  showPlaying();
}
let measuring=false;
async function benchmark(options={}) {
  if(draftModel||measuring)throw Error('请先结束草案预览或当前测量');
  const {renderer=accelerator.enabled?'webgl':'svg'}=options;
  if(!['svg','webgl'].includes(renderer))throw Error('渲染方式需要 svg 或 webgl');
  const gpu=renderer==='webgl',temporary=gpu&&!accelerator.enabled;
  const before={time,mode,playing:transport.onTimeline,pose:displayPose,options:displayOptions};
  const source=session.model,revision=source.revision;
  const unchanged=()=>!draftModel&&session.model===source&&source.revision===revision;
  pause();measuring=true;
  try{
    if(gpu&&!(await accelerator.set(true)))throw Error(accelerator.state().issue||'预览准备已取消');
    const surface=()=>gpu?$('playbackCanvas').firstElementChild:drawing.svg;
    const result=await measureFrames({...options,duration:source.animation.duration,svg:surface,seek:t=>{
      if(!unchanged()||transport.playing)throw Error('测量期间工程或播放状态已变更');
      seek(t,gpu);
      if(gpu&&!accelerator.active)throw Error(accelerator.state().issue||'WebGL 测量已中止');
    }});
    return {...result,renderer,...gpu&&{webgl:accelerator.state().stats}};
  }finally{
    measuring=false;
    if(temporary)accelerator.set(false);
    if(unchanged()&&!transport.playing){
      time=before.time;mode=before.mode;display(before.pose,before.options);
      if(before.playing)play();
    }
  }
}
function play(liveClock) {
  if(transport.playing){pause();return;}
  const model=draftModel??session.model;
  if(time>=model.animation.duration)time=0;
  transport.start(model,time,liveClock);
  showPlaying();
}
function showPlaying(){
  $('play').textContent='Ⅱ';$('play').setAttribute('aria-label','暂停');
  showMode();accelerator.prepare();
}
function rebuild() {
  accelerator.reset();draftModel=null;
  drawing=mountDrawing($('drawing'),session.model,parts?{onSource:svg=>recordParts(svg,parts)}:undefined);
  $('docTitle').textContent=session.model.title;$('workTitle').textContent=session.model.title;document.title=session.model.title+' · SVG Live2D Studio';
  const [,,width,height]=session.model.view;
  $('viewSize').textContent=width+' × '+height;
  $('board').style.setProperty('--ratio',width/height);
  $('handles').setAttribute('viewBox',session.model.view.join(' '));
}
function dispatch(command) {
  if(command.op==='selection.set')return setSelection(command.ids,command.point??0,command);
  function success(rev){review.operation(command,rev,true,'',session.model);return rev;}
  function failed(err){review.operation(command,session.model.revision,false,err.message);throw err;}
  try{const result=editDocument(command);return result?.then?result.then(success,failed):success(result);}
  catch(e){return failed(e);}
}
function setsPose(command){return command.op==='pose'||(command.op==='batch'&&command.commands.some(c=>c.op==='pose'));}
function editDocument(command) {
  if(draftModel)restoreDocument();
  if(sendLive)return sendLive(command);
  const wasPlaying=transport.onTimeline,previous=session.model.revision;pause();
  const rev=session.dispatch(command);
  if(rev===previous){if(wasPlaying)play();return rev;}
  // Edits to authoring data always rebuild derived geometry from the new rest drawing.
  const poseOnly=command.op==='pose';
  if(poseOnly)accelerator.reset();
  if(!poseOnly){selected=readSelection(session.model,session.index).ids.at(-1);rebuild();controls();timelineSettings();refreshPanels();}
  if(setsPose(command)) {mode='pose';display(session.model.pose);}
  else if(mode==='animation') seek(keyPreviewTime(session.model,time)); else display(session.model.pose);
  inspector();historyState();layers();refreshDepth();
  if(wasPlaying && !setsPose(command)) play();
  if(recovery)recovery.save(snapshot()).catch(e=>notify('本机自动保存失败，请使用保存工程 · '+e.message));
  return rev;
}
function historyState(){
  const m=session.model,h=m.history;
  $('undo').disabled=h.cursor===0;$('redo').disabled=h.cursor===h.entries.length;
  $('revision').textContent='rev '+m.revision+'  ·  '+h.cursor+' / '+h.entries.length;
}
function activePath(){const n=session.index.get(selected);return n?.[0]==='path'?n:undefined;}
function getSelection(){return readSelection(session.model,session.index).ids;}
function showSelection(state){
  selected=state.ids.at(-1);pointIndex=state.point;inspector();layers();refreshPanels();
}
function setSelection(ids,point=0,guard={}) {
  const command={...guard,op:'selection.set',ids,point};
  if(command.clipInstance)clipLocalMap(drawing.svg,ids.at(-1),command.clipInstance);
  if(sendLive)return sendLive(command);
  if(command.expectRevision!==undefined&&command.expectRevision!==session.model.revision)throw Error('工程版本冲突');
  const state=writeSelection(session.model,session.index,command);
  showSelection(state);return state;
}
function selectPath(id,index=0) {
  return setSelection([id],index,{clipInstance:null});
}
function pick(id,extend){
  if(!extend)return selectPath(id);
  const ids=getSelection();return setSelection(ids.includes(id)?ids.filter(v=>v!==id):[...ids,id]);
}
function stageGeometry(){
  if(accelerator.active)pause();
  if(Object.values(report.modeling.meshes).some(m=>!m.affine&&!m.surfaceMap))
    report=drawing.draw(displayPose,{...displayOptions,inspectGeometry:true});
  return report;
}
function clipContours(paint,point){
  const pose=stageGeometry();
  return clipContourCandidates(drawing.svg,session.index,paint,point,(id,instance)=>pointSpace(drawing.svg,id,pose,instance));
}
function updateHandle(){
  if(!stageHandle)return;
  if(document.getElementById('pickClipContour')?.getAttribute('aria-pressed')==='true'){stageHandle.refresh(null);return;}
  const path=showHandle&&!transport.playing&&!accelerator.active&&!draftModel&&activePath(),d=path&&path[1].d,point=d&&pointsOf(d)[pointIndex];
  if(!point||!report){stageHandle.refresh(null);return;}
  stageHandle.refresh({svg:drawing.svg,id:selected,index:pointIndex,d,point,revision:session.model.revision,frame:stageGeometry(),clipInstance:readSelection(session.model,session.index).clipInstance});
}
function inspector(){
  const path=activePath(),pts=path?pointsOf(path[1].d):[];
  pointIndex=Math.max(0,Math.min(pointIndex,pts.length-1));
  $('object').textContent=session.index.has(selected)?selected:'—';$('point').max=Math.max(0,pts.length-1);$('point').value=pointIndex;
  const pt=pts[pointIndex];$('px').value=pt?.x??'';$('py').value=pt?.y??'';
  if(editor)indicator.selection(getSelection(),pointIndex,pt);
  $('applyPoint').disabled=!pt;$('applyStyle').disabled=!session.index.has(selected);
  const val=effectiveStyle(drawing.svg,selected,'fill'),rgb=/^rgb\((\d+), (\d+), (\d+)\)$/.exec(val);
  $('fill').value=rgb?'#'+rgb.slice(1).map(v=>(+v).toString(16).padStart(2,'0')).join(''):val;
  if(/^#[a-f\d]{6}$/i.test($('fill').value))$('swatch').value=$('fill').value;
  updateHandle();
}
function layers(){
  if(editor)layerView.refresh();
}
function controls(){
  const box=$('params'),filter=addParameterFilter(box,session.model.rig);
  for(const [id,p] of Object.entries(session.model.rig.parameters)){
    const row=document.createElement('div');row.className='param';row.dataset.parameter=id;
    const head=document.createElement('div');head.className='param-head';
    const label=document.createElement('label');label.htmlFor='param-'+id;label.textContent=p.label??id;
    const out=document.createElement('output');out.id='out-'+id;head.append(label,out);
    const range=document.createElement('input');
    Object.assign(range,{id:'param-'+id,type:'range',min:p.min,max:p.max,step:Math.min(.1,(p.max-p.min)/100)});
    const driver=session.model.rig.parameterDrivers?.find(d=>d.target===id);
    if(driver){range.disabled=true;label.textContent+=' ← '+driver.source;}
    range.oninput=safe(()=>{
      if(transport.playing)stopPlayback();
      display({...displayPose,[id]:Number(range.value)},{previewPose:true},range.matches(':active'));
    });
    range.onchange=safe(async()=>{
      const value=Number(range.value),key=panels.find(p=>p.autoKey)?.autoKey(id,value);
      if(!key)return dispatch({op:'pose',values:{[id]:value}});
      await dispatch(key);
      if(key.clip)seekClip(key.clip,key.time);else seek(key.time);
    });
    row.append(head,range);box.append(row);
  }
  filter?.();
  const sel=$('surface');sel.replaceChildren();
  for(const s of session.model.rig.surfaces){const o=document.createElement('option');o.value=s.id;o.textContent=s.id;sel.append(o);}
  $('depthPanel').hidden=!sel.length;refreshDepth();
}
function refreshDepth(){const s=session.model.rig.surfaces.find(v=>v.id===$('surface').value);$('depth').value=s?.depth??'';}
function snapshot(){
  const m=structuredClone(session.model);
  m.workspace={...m.workspace,time,mode,playing:transport.onTimeline,selected:selected??null,selection:getSelection(),point:pointIndex};
  return m;
}
async function localDisplayPng(source) {
  const response=await fetch('/api/raster-png',{method:'POST',headers:{'Content-Type':'image/svg+xml'},body:source});
  if(!response.ok)throw Error((await response.json()).error);
  return response.blob();
}
function exportDisplayedMedia(options,progress) {
  const displayPng=document.body.dataset.live==='true'?localDisplayPng:undefined;
  return exportMedia(draftModel??session.model,options,progress,{pose:displayPose,context:displayOptions},displayPng);
}
function timelineSettings() {
  const d=session.model.animation.duration;
  $('time').max=d;$('duration').textContent='/ '+d.toFixed(2)+' s';time=Math.max(0,Math.min(time,d));
}
function restoreDocument(){
  pause();rebuild();if(mode==='animation')seek(time);else display(session.model.pose);
  notify('已返回工程');
}
function previewCommand(command,atTime){
  return displayDraft(command,session.preview(command),atTime);
}
function displayDraft(command,draft,atTime){
  pause();accelerator.reset();draftModel=draft.model;
  try{
    drawing=mountDrawing($('drawing'),draftModel);
    if(Number.isFinite(atTime))seek(keyPreviewTime(draftModel,atTime));
    else if(setsPose(command))display(draftModel.pose,{previewPose:true});
    else if(mode==='animation')seek(time);
    else display(draftModel.pose);
  }
  catch(e){restoreDocument();throw e;}
  notify('草案预览 · 基于 rev '+draft.baseRevision);
  return {baseRevision:draft.baseRevision,revision:draft.revision,report};
}
function previewPanel(command,atTime){
  const result=previewCommand(command,atTime),owner=draftModel;
  return {...result,model:owner,active:()=>draftModel===owner,cancel(){if(draftModel===owner)restoreDocument();}};
}
function loadProject(m,via='open') {
  const next=documentSession(m),w=m.workspace??{};
  const start=!session&&document.body.dataset.live!=='true'?openingTime(openingOptions,m.animation.duration):undefined;
  if(!Number.isFinite(w.time??0))throw Error('工程保存的播放位置无效');
  const selection=readSelection(m,next.index);
  pause();
  // Stage a full mount while the existing asset is still available to roll back on invalid rig data.
  const old=session, oldDrawing=drawing;
  try {session=next;rebuild();} catch(e) {session=old;drawing=oldDrawing;if(oldDrawing)$('drawing').replaceChildren(oldDrawing.svg);throw e;}
  selected=selection.ids.at(-1);
  pointIndex=selection.point;time=start??w.time??0;mode=start!=null||w.mode==='animation'?'animation':'pose';
  const auto=w.playing===true&&mode==='animation'||!old&&!editor&&w.playing===undefined;
  const shouldPlay=start==null&&auto&&document.body.dataset.live!=='true';
  if(shouldPlay){mode='animation';if(time>=m.animation.duration)time=0;}
  timelineSettings();refreshPanels();
  controls();if(mode==='animation')seek(time);else display(m.pose);
  inspector();layers();historyState();
  if(old&&via!=='live-sync')viewport?.reset();
  review.opened(m,via);
  const issueCount=svgSupport(m).issues.length;
  notify(m.source.name+(issueCount?' · '+issueCount+' 项 SVG 说明可在「工程与画幅」中查看':' · SVG'));
  recovery?.opened();
  if(shouldPlay)play({opening:!old});
}
function setTransport(t,running,kind='animation'){
  if(!running&&kind==='animation')t=keyPreviewTime(draftModel??session.model,t);
  if(sendLive)return sendLive({op:'transport',time:t,playing:running,mode:kind});
  if(transport.playing&&!running&&t===time&&kind==='animation')return pause();
  pause();if(kind==='pose'){time=0;mode='pose';display(session.model.pose);}else {seek(t);if(running)play();}
}
function scrub(t,clip){
  if(clip)return seekClip(clip,t,true);
  if(sendLive)return setTransport(t,false);
  if(transport.playing)stopPlayback();
  return seek(t,true);
}
function finishScrub(){
  if(!transport.playing&&!measuring&&accelerator.hide())display(displayPose,displayOptions);
}
$('play').onclick=safe(()=>setTransport(time,!transport.playing));
$('time').oninput=safe(e=>e.target.matches(':active')?scrub(e.target.valueAsNumber):setTransport(e.target.valueAsNumber,false));
for(const event of ['pointerup','pointercancel','blur'])window.addEventListener(event,safe(finishScrub));
$('rest').onclick=safe(()=>setTransport(0,false,'pose'));
async function setAcceleration(enabled){
  if(!enabled&&accelerator.hide())display(displayPose,displayOptions);
  await accelerator.set(enabled);
  return accelerator.state();
}
$('accelerate').onclick=safe(async()=>{
  const enable=!accelerator.enabled;
  notify(enable?'正在准备 WebGL 预览，可再次点击取消':'已切回 SVG 预览');
  const state=await setAcceleration(enable);
  if(enable&&state.ready)notify('WebGL 已就绪 · 播放时启用，暂停后编辑原稿');
});
addEventListener('pagehide',event=>{if(!event.persisted){accelerator.reset();voice.dispose();}});
$('open').onclick=()=>$('file').click();
$('file').onchange=async()=>{
  const input=$('file'),file=input.files[0],prior=session,revision=prior.model.revision;
  if(!file)return;
  try{
    const data=await readProjectFile(file);
    if(file!==input.files[0])return;
    if(prior!==session||revision!==session.model.revision)throw Error('读取文件时工程已变更，请重新选择文件');
    loadProject(data);
  }catch(e){if(file===input.files[0])notify(e.message);}
  finally{if(file===input.files[0])input.value='';}
};
$('save').onclick=()=>saveAs(session.model.title+'.svgrig.json',JSON.stringify(snapshot()),'application/json');
$('export').onclick=()=>saveAs(session.model.title+'.svg',svgXml(session.model.source.svg),'image/svg+xml');
$('undo').onclick=safe(()=>dispatch({op:'undo'}));$('redo').onclick=safe(()=>dispatch({op:'redo'}));
$('surface').onchange=refreshDepth;
$('applyDepth').onclick=safe(()=>dispatch({op:'surface-depth',id:$('surface').value,value:$('depth').valueAsNumber}));
const clipPick=document.createElement('button');clipPick.id='pickClipContour';clipPick.textContent='定位裁剪边界';clipPick.hidden=true;
clipPick.title='点击角色上的着色区域，选取最近的原生裁剪路径';clipPick.setAttribute('aria-pressed','false');
if(editor)$('editMode').after(clipPick);
clipPick.onclick=()=>{clipPick.setAttribute('aria-pressed',clipPick.getAttribute('aria-pressed')!=='true');updateHandle();};
$('editMode').onclick=()=>{showHandle=!showHandle;$('editMode').setAttribute('aria-pressed',showHandle);$('editMode').textContent=showHandle?'隐藏控制点':'显示控制点';clipPick.hidden=!showHandle;clipPick.setAttribute('aria-pressed','false');updateHandle();};
$('point').onchange=safe(()=>setSelection(getSelection(),parseInt($('point').value)||0));
$('applyPoint').onclick=safe(()=>dispatch({op:'point',id:selected,index:pointIndex,x:$('px').valueAsNumber,y:$('py').valueAsNumber}));
$('applyStyle').onclick=safe(()=>dispatch({op:'style',id:selected,name:'fill',value:$('fill').value.trim()}));
$('swatch').oninput=()=>{$('fill').value=$('swatch').value;};
$('drawing').onclick=safe(e=>{
  if(!editor||transport.playing)return;
  const multi=e.shiftKey||e.ctrlKey||e.metaKey;
  const id=pickedSource(drawing.svg,e,session.index,showHandle&&!draftModel&&!multi);
  if(!id)return;
  const path=session.index.get(id);
  if(showHandle&&!draftModel&&!multi&&(e.altKey||clipPick.getAttribute('aria-pressed')==='true')){
    const point=[e.clientX,e.clientY],candidate=clipContours(id,point)[0];
    if(!candidate||candidate.issue){notify(candidate?.issue??'此着色区域没有可定位的原生路径裁剪');return;}
    clipPick.setAttribute('aria-pressed','false');
    const {owner,member,source}=candidate,clipInstance={owner,member},d=session.index.get(source)[1].d;
    const endpoint=nearestPosedEndpoint(drawing.svg,source,d,stageGeometry(),point,clipInstance);
    return setSelection([source],endpoint,{clipInstance});
  }
  if(showHandle&&!draftModel&&!multi&&path?.[0]==='path')
    return selectPath(id,nearestPosedEndpoint(drawing.svg,id,path[1].d,stageGeometry(),[e.clientX,e.clientY]));
  return pick(id,multi);
});
function locateSelection(){
  if(!selected)return false;
  layerView.reveal(selected);
  const path=activePath(),p=path&&pointsOf(path[1].d)[pointIndex];
  if(p)panels.find(panel=>panel.locatePoint)?.locatePoint(p);
  return true;
}
function stepPoint(step){
  const path=activePath();if(!path||transport.playing)return false;
  const count=pointsOf(path[1].d).length;if(!count)return false;
  const next=Math.max(0,Math.min(count-1,pointIndex+step)),state=readSelection(session.model,session.index);
  return Promise.resolve(setSelection(state.ids,next,{expectRevision:session.model.revision,expectSelectionSequence:state.sequence})).then(locateSelection);
}
const viewport=editor?mountViewport({
  board:$('board'),header:document.querySelector('.history'),notify,pause,refresh:updateHandle,crop:accelerator.crop,
  frame:()=>selectionBounds(drawing.svg,readSelection(session.model,session.index),stageGeometry()),
  timeline:()=>panels.find(p=>p.toggleSheet)?.toggleSheet()
}):null;
const workspaceActions={play:()=>setTransport(time,!transport.playing),...viewport?.actions};
if(editor)Object.assign(workspaceActions,{
  undo:()=>$('undo').disabled?false:dispatch({op:'undo'}),
  redo:()=>$('redo').disabled?false:dispatch({op:'redo'}),
  escape:()=>viewport.cancel()?true:draftModel?restoreDocument():getSelection().length?setSelection([]):false,
  tools:()=>{const input=$('toolSearch');if(!input.getClientRects().length)return false;input.focus();input.select();},
  locate:locateSelection,previous:()=>stepPoint(-1),next:()=>stepPoint(1)
});
installWorkspaceKeys({board:$('board'),layers:$('layerList'),actions:workspaceActions,onError:notify});
// The antialiasing apron of a deformed SVG surface uses device pixels.
// A paused pose also needs its screen-space clips refreshed after a layout change.
new ResizeObserver(([entry])=>{
  if(report&&!transport.playing&&entry.contentRect.width>0&&entry.contentRect.height>0)display(displayPose,displayOptions);
}).observe($('board'));
document.body.style.visibility='';
loadProject(JSON.parse($('project').textContent));
if(accelerator.enabled)accelerator.prepare();
if(editor){
  mountLayerDrawer($('layersPane'));
  const ctx={scrub,precision:viewport.precision,service:cmd=>requestCommand({...cmd,expectRevision:session.model.revision}),model:()=>session.model,index:()=>session.index,selected:()=>selected,svg:()=>drawing.svg,assessment,
    stopAudition:()=>{if(transport.playing&&!transport.onTimeline)pause();},
    playRange:(from,until)=>{pause();seek(from);play({from,until,includeStart:true});},
    inspectGeometry:()=>{pause();return drawing.draw(displayPose,{...displayOptions,inspectGeometry:true});},
    previewWarmup:seconds=>display(sampleAuthoredMotion(draftModel??session.model,time),{time,animation:true,delta:0,warmupSeconds:seconds}),
    exportPose:()=>({time,pose:displayPose}),isPlaying:()=>transport.playing,frameRate:()=>panels.find(p=>p.frameRate)?.frameRate(),pause,seekClip,auditionClip,select:selectPath,getSelection,setSelection,observe:()=>report,capabilities:currentCapabilities,benchmark,
    exportDisplayedMedia,dispatch,notify,saveAs,posePanel,preview:previewPanel,restore:restoreDocument,seek:s=>setTransport(s,false)};
  if($('psd-decoder')){
    const {mountPsdPanel}=await import('studio/psd-panel.mjs');
    const host=document.createElement('div');$('tools').append(host);
    panels.push(mountPsdPanel({...ctx,host,load:loadProject,decoder:globalThis.agPsd}));
  }
  for(const mount of editorPanels){
    const host=document.createElement('div');$('tools').append(host);panels.push(mount({...ctx,host}));
  }
  mountToolSearch($('toolSearch'),$('toolResults'),panels.find(p=>p.modelTools)?.modelTools,notify);
  if(recovery){
    const refreshEntry=mountProjectEntry({canvas:$('board').parentNode,model:ctx.model,load:loadProject,save:()=>$('save').click()});
    if(refreshEntry)panels.push(refreshEntry);
    const host=document.createElement('div');$('tools').append(host);
    mountRecoveryPanel({...ctx,host,recovery,load:loadProject});
  }
  else{
    const button=document.createElement('button');button.textContent='下载上一次修改前的工程';
    button.onclick=safe(async()=>{const m=await previousLiveProject();saveAs(m.title+'.recovered.svgrig.json',JSON.stringify(m),'application/json');});
    $('tools').append(button);
  }
}
window.studio={...editor&&{ai:editorAI({session:()=>session,draft:()=>draftModel,display:displayDraft,dispatch,restore:restoreDocument})},
  ...attachmentQueries(()=>({svg:drawing.svg,screen:accelerator.screen,attachments:report.modeling.attachments})),dispatch,
  stageHits:(points,pixels)=>stageHits(drawing.svg,session,report,points,pixels,parts),
  poseAxis:(posed,ids)=>poseAxis(session.model,posed,ids),
  pinPlan:options=>pinPlan(session.model,options),reviewStructure:id=>inspectStructure(session.model,id),inspect:id=>session.inspect(id),resources:uri=>resourceInfo(session.model,uri),exposure:rule=>analyzeExposure(session.model,rule),forecastView:(cmd,size)=>forecastView(session.model,cmd,size),previewCommand,discardPreview:restoreDocument,load:loadProject,snapshot,seek:s=>{pause();return seek(s);},play,pause,observe:()=>structuredClone(report),
  capabilities:currentCapabilities,assessment,benchmark,setAcceleration,rendererState:accelerator.state,audioState:()=>voice.state(),diagnostics:()=>svgSupport(session.model),layers:options=>layerView.query(options),
  exportMedia:exportDisplayedMedia,
  replayIdentity:()=>replayIdentity(draftModel??session.model),replay:spec=>replayTake(draftModel??session.model,spec),
  auditMotion:spec=>auditMotion(draftModel??session.model,spec),
  sourceStroke:query=>inspectSourceStrokes(draftModel??session.model,query),
  recovery:recovery?{list:recovery.list,flush:recovery.flush,restore:async id=>loadProject(await recovery.open(id)),remove:recovery.remove}:document.body.dataset.live==='true'?{previous:previousLiveProject}:null,
  preview:(values,options={})=>{pause();return display({...session.model.pose,...checkedPose(session.model.rig,values)},{...options,previewPose:true});},
  select:selectPath,getSelection,setSelection,clipContours,boxSelection:(rect,options)=>boxSelection(session.model,session.index,rect,options),
  propertiesAt:seconds=>propertiesAt(draftModel??session.model,seconds),
  physicsAt:seconds=>physicsAt(draftModel??session.model,seconds),
  eventsBetween:(a,b,options)=>motionEventsBetween(draftModel??session.model,a,b,options),source:()=>svgXml(session.model.source.svg)};
if(document.body.dataset.live==='true'){
  $('open').hidden=true;
  sendLive=connectLive({
    currentRevision:()=>session.model.revision, notify,
    replace:m=>{
      const running=transport.onTimeline, poseChanged=JSON.stringify(session.model.pose)!==JSON.stringify(m.pose);
      m.workspace={...m.workspace,time,mode:poseChanged?'pose':mode};
      loadProject(m,'live-sync');if(running&&!poseChanged)play();
      notify('已同步到本地工程');
    },
    selection:state=>{
      session.model.workspace={...session.model.workspace,selection:state.ids,selected:state.ids.at(-1)??null,selectionRevision:state.sequence,point:state.point};
      if(state.clipInstance)session.model.workspace.clipInstance=state.clipInstance;else delete session.model.workspace.clipInstance;
      showSelection(state);
    },
    transport:(c,initial)=>{
      pause();
      if(c.mode==='pose'){mode='pose';time=0;display(session.model.pose);return;}
      const elapsed=c.time+Math.max(0,Date.now()-c.stamp)/1000;
      const sampled=c.playing?playbackTime(session.model,elapsed):{time:c.time,ended:false};
      seek(sampled.time);if(c.playing&&!sampled.ended)play({elapsed,from:initial?elapsed:c.time,includeStart:!initial&&c.time===0});
    }
  });
}
