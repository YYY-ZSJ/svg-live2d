import {documentSession,pointsOf,svgXml,checkedPose} from './model.mjs';
import {mountDrawing} from './runtime.mjs';
import {connectLive,requestCommand} from './live-client.mjs';
import {playbackTime,sampleAuthoredMotion} from './motion-runtime.mjs';
import {motionEventCursor,motionEventsBetween} from './motion-events.mjs';
import {propertiesAt} from './property-tracks.mjs';
import {physicsAt} from './dynamics.mjs';
import {readSelection,writeSelection} from './workspace-selection.mjs';
import {installWorkspaceKeys,workspaceIndicator} from './workspace-input.mjs';
import {boxSelection} from './vector-selection.mjs';
import {inspectStructure} from './structure-inspection.mjs';
import {capabilities} from './capabilities.mjs';
import {measureFrames} from './frame-performance.mjs';
import {svgSupport} from './svg-support.mjs';
import {layerBrowser} from './layer-tree.mjs';
import {exportMedia} from './export-media.mjs';
import {mountExportPanel} from './export-panel.mjs';
import {mountToolSearch} from './tool-search.mjs';
import {mountReplayPanel} from './replay-panel.mjs';
import {auditMotion} from './motion-audit.mjs';
import {replayIdentity,replayTake} from './replay-take.mjs';
import {reviewClock} from './review-clock.mjs';
import {mountReviewClock} from './review-clock-panel.mjs';
import {referenceArtwork} from './review-reference.mjs';
import {mountDriverPanel} from './parameter-driver-panel.mjs';
import {mountTransferPanel} from './keyform-transfer-panel.mjs';
import {mountCrossingPanel} from './crossing-panel.mjs';
import {effectiveStyle} from './vector-style.mjs';
import {mountVectorPanel} from './vector-panel.mjs';
import {mountPosedPathHandle,nearestPosedEndpoint,pointSpace} from './posed-path-handle.mjs';
import {clipContourCandidates,clipLocalMap} from './clip-instance.mjs';
import {mountModelingPanel} from './modeling-panel.mjs';
import {pickedSource} from './skin-surface.mjs';
import {mountMotionPanel} from './motion-panel.mjs';
import {mountPerformancePanel} from './performance-panel.mjs';
import {performanceAudio} from './performance-audio.mjs';
import {mountAuthoringPanel} from './authoring-panel.mjs';
import {mountStructurePanel} from './structure-panel.mjs';
import {mountContactBindingPanel} from './contact-binding-panel.mjs';
import {mountSourceStrokePanel} from './source-stroke-panel.mjs';
import {inspectSourceStrokes} from './source-stroke.mjs';
import {mountInteropPanel} from './interop-panel.mjs';
import {importSvgFile} from './import-browser.mjs';
import {mountResourcePanel} from './resource-panel.mjs';
import {resourceInfo} from './resource-commands.mjs';
import {mountViewPanel} from './view-panel.mjs';
import {forecastView} from './view-forecast.mjs';
import {mountExposurePanel} from './exposure-panel.mjs';
import {analyzeExposure} from './exposure.mjs';
import {mountProjectPanel} from './project-panel.mjs';
import {offlineRecovery,mountRecoveryPanel,previousLiveProject} from './recovery-panel.mjs';

const $=id=>document.getElementById(id);
const editor=document.body.dataset.mode==='editor';
const currentCapabilities=op=>capabilities(document.body.dataset.live==='true'?'live':document.body.dataset.mode,op);
const recovery=editor&&document.body.dataset.live!=='true'?offlineRecovery(location.pathname):null;
let session,drawing,selected,pointIndex=0,time=0,playing=false,clockStart=0,frame=0,mode='pose',showHandle=false,report;
let sendLive,draftModel,displayOptions,displayPose;
const panels=[];
const refreshPanels=()=>panels.forEach(refresh=>refresh());
const notify=text=>{$('msg').textContent=text;};
const indicator=workspaceIndicator($('viewLabel'));
const stageHandle=editor&&mountPosedPathHandle({handle:$('handle'),button:$('editMode'),commit:dispatch,select:(id,i)=>setSelection([id],i),notify,
  fields:([x,y])=>{$('px').value=+x.toFixed(4);$('py').value=+y.toFixed(4);}});
const voice=performanceAudio(notify);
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
  if(draftModel)return indicator.mode(playing?'草案播放':'草案预览');
  if(playing)return indicator.mode('动画播放');
  if(displayOptions?.previewPose)return indicator.mode('姿态预览');
  indicator.mode(mode==='animation'?'动画暂停':editor?'姿态编辑':'角色姿态');
}
function pause() {
  const wasPlaying=playing;playing=false;cancelAnimationFrame(frame);voice.stop();
  $('play').textContent='▶';$('play').setAttribute('aria-label','播放');showMode();
  if(wasPlaying&&showHandle)updateHandle();
}
function display(p, options) {
  report=drawing.draw(p,options);
  displayPose=p;displayOptions=options;showMode();
  $('time').value=time;$('current').textContent=time.toFixed(2);
  for(const [name,value] of Object.entries(report.pose)) {
    const field=$('param-'+name);
    if(field){field.value=value;$('out-'+name).value=(name==='blink'?value.toFixed(2):value.toFixed(1))+((draftModel??session.model).rig.parameters[name]?.unit??'');}
  }
  updateHandle();panels.forEach(panel=>panel.observe?.(report));return report;
}
function seek(seconds) {
  const m=draftModel??session.model,d=m.animation.duration;
  if(!Number.isFinite(seconds)) throw Error('时间必须为数值');
  time=Math.max(0,Math.min(d,seconds));mode='animation';
  return display(sampleAuthoredMotion(m,time),{time,animation:true});
}
async function benchmark(options={}) {
  if(draftModel)throw Error('请先结束草案预览再测量工程');
  const before={time,mode,playing};
  const source=session.model,revision=source.revision;
  pause();
  try{
    return await measureFrames({...options,duration:source.animation.duration,svg:()=>drawing.svg,seek:t=>{
      if(session.model!==source||source.revision!==revision)throw Error('测量期间工程已变更');
      seek(t);
    }});
  }finally{
    if(session.model===source&&source.revision===revision){time=before.time;mode=before.mode;
      if(mode==='animation')seek(time);else display(source.pose);
      if(before.playing)play();}
  }
}
function play(liveClock) {
  if(playing) {pause();updateHandle();return;}
  if(time>=session.model.animation.duration) time=0;
  const start=liveClock?.elapsed??time;
  const cursor=motionEventCursor(draftModel??session.model,liveClock?.from??time,{includeStart:liveClock?.includeStart??time===0});
  playing=true;clockStart=performance.now()-1000*start;$('play').textContent='Ⅱ';$('play').setAttribute('aria-label','暂停');
  showMode();
  voice.start(draftModel??session.model,start);
  function tick(now){
    if(!playing)return;
    const elapsed=Math.max(start,(now-clockStart)/1000),sampled=playbackTime(draftModel??session.model,elapsed);
    seek(sampled.time);
    voice.sync(draftModel??session.model,elapsed);
    try{for(const detail of cursor.advance(elapsed)){
      if(!playing)return;
      window.dispatchEvent(new CustomEvent('studio-motion-event',{detail}));
    }}catch(e){pause();notify(e.message);return;}
    if(sampled.ended)pause();else frame=requestAnimationFrame(tick);
  }
  frame=requestAnimationFrame(tick);
}
function rebuild() {
  draftModel=null;
  drawing=mountDrawing($('drawing'),session.model);
  $('docTitle').textContent=session.model.title;$('workTitle').textContent=session.model.title;document.title=session.model.title+' · SVG Live2D Studio';
  $('board').style.setProperty('--ratio',session.model.view[2]/session.model.view[3]);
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
  const wasPlaying=playing,previous=session.model.revision;pause();
  const rev=session.dispatch(command);
  if(rev===previous){if(wasPlaying)play();return rev;}
  // Edits to authoring data always rebuild derived geometry from the new rest drawing.
  const poseOnly=command.op==='pose';
  if(!poseOnly){selected=readSelection(session.model,session.index).ids.at(-1);rebuild();controls();timelineSettings();refreshPanels();}
  if(setsPose(command)) {mode='pose';display(session.model.pose);}
  else if(mode==='animation') seek(time); else display(session.model.pose);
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
  if(Object.values(report.modeling.meshes).some(m=>!m.affine&&!m.surfaceMap))
    report=drawing.draw(report.pose,{...displayOptions,inspectGeometry:true});
  return report;
}
function clipContours(paint,point){
  const pose=stageGeometry();
  return clipContourCandidates(drawing.svg,session.index,paint,point,(id,instance)=>pointSpace(drawing.svg,id,pose,instance));
}
function updateHandle(){
  if(!stageHandle)return;
  if(document.getElementById('pickClipContour')?.getAttribute('aria-pressed')==='true'){stageHandle.refresh(null);return;}
  const path=showHandle&&!playing&&!draftModel&&activePath(),d=path&&path[1].d,point=d&&pointsOf(d)[pointIndex];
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
  const box=$('params');box.replaceChildren();
  for(const [id,p] of Object.entries(session.model.rig.parameters)){
    const row=document.createElement('div');row.className='param';
    const head=document.createElement('div');head.className='param-head';
    const label=document.createElement('label');label.htmlFor='param-'+id;label.textContent=p.label??id;
    const out=document.createElement('output');out.id='out-'+id;head.append(label,out);
    const range=document.createElement('input');
    Object.assign(range,{id:'param-'+id,type:'range',min:p.min,max:p.max,step:id==='blink'?.01:.1});
    const driver=session.model.rig.parameterDrivers?.find(d=>d.target===id);
    if(driver){range.disabled=true;label.textContent+=' ← '+driver.source;}
    range.oninput=()=>{pause();display({...report.pose,[id]:Number(range.value)},{previewPose:true});};
    range.onchange=safe(()=>dispatch({op:'pose',values:{[id]:Number(range.value)}}));
    row.append(head,range);box.append(row);
  }
  const sel=$('surface');sel.replaceChildren();
  for(const s of session.model.rig.surfaces){const o=document.createElement('option');o.value=s.id;o.textContent=s.id;sel.append(o);}
  $('depthPanel').hidden=!sel.length;refreshDepth();
}
function refreshDepth(){const s=session.model.rig.surfaces.find(v=>v.id===$('surface').value);$('depth').value=s?.depth??'';}
function snapshot(){
  const m=structuredClone(session.model);
  m.workspace={...m.workspace,time,mode,playing,selected:selected??null,selection:getSelection(),point:pointIndex};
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
function previewCommand(command){
  const draft=session.preview(command);
  pause();draftModel=draft.model;
  try{
    drawing=mountDrawing($('drawing'),draftModel);
    if(setsPose(command))display(draftModel.pose,{previewPose:true});
    else if(mode==='animation')seek(time);
    else display(draftModel.pose);
  }
  catch(e){restoreDocument();throw e;}
  notify('草案预览 · 基于 rev '+draft.baseRevision);
  return {baseRevision:draft.baseRevision,revision:draft.revision,report};
}
function loadProject(m,via='open') {
  pause();const next=documentSession(m);
  // Stage a full mount while the existing asset is still available to roll back on invalid rig data.
  const old=session, oldDrawing=drawing;
  try {session=next;rebuild();} catch(e) {session=old;drawing=oldDrawing;if(oldDrawing)$('drawing').replaceChildren(oldDrawing.svg);throw e;}
  const w=m.workspace??{},selection=readSelection(m,session.index);selected=selection.ids.at(-1);
  pointIndex=selection.point;time=w.time??0;mode=w.mode??'pose';
  $('docTitle').textContent=m.title;$('workTitle').textContent=m.title;document.title=m.title+' · SVG Live2D Studio';
  timelineSettings();refreshPanels();
  controls();if(mode==='animation')seek(time);else display(m.pose);
  inspector();layers();historyState();
  review.opened(m,via);
  const issueCount=svgSupport(m).issues.length;
  notify(m.source.name+(issueCount?' · '+issueCount+' 项 SVG 说明可在「工程与画幅」中查看':' · SVG'));
  recovery?.opened();
  if(w.playing===true&&mode==='animation'&&document.body.dataset.live!=='true')play();
}
function setTransport(t,running,kind='animation'){
  if(sendLive)return sendLive({op:'transport',time:t,playing:running,mode:kind});
  pause();if(kind==='pose'){time=0;mode='pose';display(session.model.pose);}else {seek(t);if(running)play();}
}
$('play').onclick=safe(()=>setTransport(time,!playing));$('time').oninput=safe(()=>setTransport(+$('time').value,false));
$('rest').onclick=safe(()=>setTransport(0,false,'pose'));
$('open').onclick=()=>$('file').click();$('file').onchange=async()=>{
  try{const file=$('file').files[0];if(file)loadProject(/\.svg$/i.test(file.name)?await importSvgFile(file):JSON.parse(await file.text()));}catch(e){notify(e.message);}
  $('file').value='';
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
  if(!editor||playing)return;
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
  const path=activePath();if(!path||playing)return false;
  const count=pointsOf(path[1].d).length;if(!count)return false;
  const next=Math.max(0,Math.min(count-1,pointIndex+step)),state=readSelection(session.model,session.index);
  return Promise.resolve(setSelection(state.ids,next,{expectRevision:session.model.revision,expectSelectionSequence:state.sequence})).then(locateSelection);
}
const workspaceActions={play:()=>setTransport(time,!playing)};
if(editor)Object.assign(workspaceActions,{
  undo:()=>$('undo').disabled?false:dispatch({op:'undo'}),
  redo:()=>$('redo').disabled?false:dispatch({op:'redo'}),
  escape:()=>draftModel?restoreDocument():getSelection().length?setSelection([]):false,
  locate:locateSelection,previous:()=>stepPoint(-1),next:()=>stepPoint(1)
});
installWorkspaceKeys({board:$('board'),layers:$('layerList'),actions:workspaceActions,onError:notify});
// The antialiasing apron of a deformed SVG surface uses device pixels.
// A paused pose also needs its screen-space clips refreshed after a layout change.
new ResizeObserver(([entry])=>{
  if(report&&!playing&&entry.contentRect.width>0&&entry.contentRect.height>0)display(report.pose,displayOptions);
}).observe($('board'));
loadProject(JSON.parse($('project').textContent));
if(editor){
  const ctx={service:cmd=>requestCommand({...cmd,expectRevision:session.model.revision}),model:()=>session.model,index:()=>session.index,selected:()=>selected,svg:()=>drawing.svg,assessment,
    inspectGeometry:()=>{pause();return drawing.draw(report.pose,{animation:mode==='animation',time,inspectGeometry:true});},
    pause,select:selectPath,getSelection,setSelection,observe:()=>report,capabilities:currentCapabilities,benchmark,
    exportDisplayedMedia,dispatch,notify,saveAs,preview:previewCommand,restore:restoreDocument,seek:s=>setTransport(s,false)};
  for(const mount of [mountAuthoringPanel,mountDriverPanel,mountVectorPanel,mountModelingPanel,mountTransferPanel,mountMotionPanel,mountPerformancePanel,mountStructurePanel,mountContactBindingPanel,mountSourceStrokePanel,mountCrossingPanel,mountExposurePanel,mountViewPanel,mountResourcePanel,mountInteropPanel,mountProjectPanel,mountExportPanel,mountReplayPanel,mountReviewClock]){
    const host=document.createElement('div');$('tools').append(host);panels.push(mount({...ctx,host}));
  }
  mountToolSearch($('toolSearch'),$('toolResults'));
  if(recovery){const host=document.createElement('div');$('tools').append(host);mountRecoveryPanel({...ctx,host,recovery,load:loadProject});}
  else{
    const button=document.createElement('button');button.textContent='下载上一次修改前的工程';
    button.onclick=safe(async()=>{const m=await previousLiveProject();saveAs(m.title+'.recovered.svgrig.json',JSON.stringify(m),'application/json');});
    $('tools').append(button);
  }
}
window.studio={dispatch,reviewStructure:id=>inspectStructure(session.model,id),inspect:id=>session.inspect(id),resources:uri=>resourceInfo(session.model,uri),exposure:rule=>analyzeExposure(session.model,rule),forecastView:(cmd,size)=>forecastView(session.model,cmd,size),previewCommand,discardPreview:restoreDocument,load:loadProject,snapshot,seek:s=>{pause();return seek(s);},play,pause,observe:()=>structuredClone(report),
  capabilities:currentCapabilities,assessment,benchmark,audioState:()=>voice.state(),diagnostics:()=>svgSupport(session.model),layers:options=>layerView.query(options),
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
      const running=playing, poseChanged=JSON.stringify(session.model.pose)!==JSON.stringify(m.pose);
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
}else if(!editor&&session.model.workspace?.playing===undefined)play();
