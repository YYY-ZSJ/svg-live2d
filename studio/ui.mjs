import {documentSession,pointsOf,sample,svgXml,checkedPose} from './model.mjs';
import {mountDrawing} from './runtime.mjs';
import {connectLive} from './live-client.mjs';
import {playbackTime} from './motion-runtime.mjs';
import {effectiveStyle} from './vector-style.mjs';
import {mountVectorPanel} from './vector-panel.mjs';
import {mountModelingPanel} from './modeling-panel.mjs';
import {pickedSource} from './skin-surface.mjs';
import {mountMotionPanel} from './motion-panel.mjs';
import {mountAuthoringPanel} from './authoring-panel.mjs';
import {mountStructurePanel} from './structure-panel.mjs';
import {mountInteropPanel} from './interop-panel.mjs';
import {importSvgFile} from './import-browser.mjs';
import {mountResourcePanel} from './resource-panel.mjs';
import {resourceInfo} from './resource-commands.mjs';
import {mountExposurePanel} from './exposure-panel.mjs';
import {analyzeExposure} from './exposure.mjs';
import {mountProjectPanel} from './project-panel.mjs';

const $=id=>document.getElementById(id);
const editor=document.body.dataset.mode==='editor';
let session,drawing,selected,pointIndex=0,time=0,playing=false,clockStart=0,frame=0,mode='pose',showHandle=false,report;
let sendLive,draftModel,displayOptions;
const panels=[];
const refreshPanels=()=>panels.forEach(refresh=>refresh());
const notify=text=>{$('msg').textContent=text;};
const safe=fn=>(...args)=>{try{const result=fn(...args);return result?.catch?result.catch(e=>notify(e.message)):result;}catch(e){notify(e.message);}};
function saveAs(name,data,type) {
  const url=URL.createObjectURL(new Blob([data],{type})),a=document.createElement('a');
  a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
function pause() {playing=false;cancelAnimationFrame(frame);$('play').textContent='▶';$('play').setAttribute('aria-label','播放');}
function display(p, options) {
  report=drawing.draw(p,options);
  displayOptions=options;
  $('time').value=time;$('current').textContent=time.toFixed(2);
  for(const [name,value] of Object.entries(p)) {
    const field=$('param-'+name);
    if(field){field.value=value;$('out-'+name).value=(name==='blink'?value.toFixed(2):value.toFixed(1))+((draftModel??session.model).rig.parameters[name]?.unit??'');}
  }
  updateHandle();return report;
}
function seek(seconds) {
  const m=draftModel??session.model,d=m.animation.duration;
  if(!Number.isFinite(seconds)) throw Error('时间必须为数值');
  time=Math.max(0,Math.min(d,seconds));mode='animation';
  return display(sample(m,time),{time,animation:true});
}
function play() {
  if(playing) {pause();updateHandle();return;}
  if(time>=session.model.animation.duration) time=0;
  playing=true;clockStart=performance.now()-1000*time;$('play').textContent='Ⅱ';$('play').setAttribute('aria-label','暂停');
  function tick(now){
    if(!playing)return;
    const sampled=playbackTime(draftModel??session.model,(now-clockStart)/1000);
    seek(sampled.time);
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
  if(draftModel)restoreDocument();
  if(sendLive)return sendLive(command);
  const wasPlaying=playing;pause();
  const rev=session.dispatch(command);
  // Edits to authoring data always rebuild derived geometry from the new rest drawing.
  const poseOnly=command.op==='pose';
  if(!poseOnly){rebuild();controls();timelineSettings();refreshPanels();}
  if(poseOnly) {mode='pose';display(session.model.pose);}
  else if(mode==='animation') seek(time); else display(session.model.pose);
  inspector();historyState();layers();refreshDepth();
  if(wasPlaying && !poseOnly) play();
  return rev;
}
function historyState(){
  const m=session.model,h=m.history;
  $('undo').disabled=h.cursor===0;$('redo').disabled=h.cursor===h.entries.length;
  $('revision').textContent='rev '+m.revision+'  ·  '+h.cursor+' / '+h.entries.length;
}
function activePath(){const n=session.index.get(selected);return n?.[0]==='path'?n:undefined;}
function selectPath(id,index=0) {
  if(!session.index.has(id))return;
  selected=id;pointIndex=index;inspector();layers();refreshPanels();
}
function updateHandle(){
  if(!editor || !showHandle || playing || !activePath()){ $('handle').style.display='none';return; }
  const el=drawing.svg.getElementById(selected),mat=el?.getScreenCTM(),overlay=$('handles').getScreenCTM();
  const point=pointsOf(activePath()[1].d)[pointIndex];
  if(!mat||!overlay||!point){$('handle').style.display='none';return;}
  const p=new DOMPoint(point.x,point.y).matrixTransform(mat).matrixTransform(overlay.inverse());
  $('handle').setAttribute('cx',p.x);$('handle').setAttribute('cy',p.y);$('handle').style.display='block';
}
function inspector(){
  const path=activePath(),pts=path?pointsOf(path[1].d):[];
  pointIndex=Math.max(0,Math.min(pointIndex,pts.length-1));
  $('object').textContent=session.index.has(selected)?selected:'—';$('point').max=Math.max(0,pts.length-1);$('point').value=pointIndex;
  const pt=pts[pointIndex];$('px').value=pt?.x??'';$('py').value=pt?.y??'';
  $('applyPoint').disabled=!pt;$('applyStyle').disabled=!session.index.has(selected);
  const val=effectiveStyle(drawing.svg,selected,'fill'),rgb=/^rgb\((\d+), (\d+), (\d+)\)$/.exec(val);
  $('fill').value=rgb?'#'+rgb.slice(1).map(v=>(+v).toString(16).padStart(2,'0')).join(''):val;
  if(/^#[a-f\d]{6}$/i.test($('fill').value))$('swatch').value=$('fill').value;
  updateHandle();
}
function layers(){
  if(!editor)return;
  const term=$('search').value.toLowerCase().trim(),list=$('layerList');list.replaceChildren();
  const m=session.model, groupIds=m.rig.bone?.members??[];
  const rows=term?[...session.index].filter(([id,n])=>(id.toLowerCase().includes(term)||String(n[1]['inkscape:label']??'').toLowerCase().includes(term))).slice(0,80)
    :(groupIds.length?groupIds.map(id=>[id,session.index.get(id)]):[...session.index].filter(([,n])=>n[0]==='path').slice(0,80));
  const selectedEl=drawing.svg.getElementById(selected);
  for(const [id,n] of rows){
    const btn=document.createElement('button'),el=drawing.svg.getElementById(id);
    btn.textContent=n[1]['inkscape:label']??id;btn.title=id;
    if(el?.contains(selectedEl))btn.className='active';
    btn.onclick=()=>selectPath(id);list.append(btn);
  }
  $('layerCount').textContent=groupIds.length?groupIds.length+' 组':rows.length+' 项';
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
    let draft;
    range.oninput=()=>{pause();draft={...report.pose,[id]:Number(range.value)};display(draft);};
    range.onchange=safe(()=>{const pending=dispatch({op:'pose',values:draft??{...report.pose,[id]:Number(range.value)}});draft=null;return pending;});
    row.append(head,range);box.append(row);
  }
  const sel=$('surface');sel.replaceChildren();
  for(const s of session.model.rig.surfaces){const o=document.createElement('option');o.value=s.id;o.textContent=s.id;sel.append(o);}
  $('depthPanel').hidden=!sel.length;refreshDepth();
}
function refreshDepth(){const s=session.model.rig.surfaces.find(v=>v.id===$('surface').value);$('depth').value=s?.depth??'';}
function snapshot(){
  const m=structuredClone(session.model);
  m.workspace={time,mode,playing,selected,point:pointIndex};
  return m;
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
  try{drawing=mountDrawing($('drawing'),draftModel);if(mode==='animation')seek(time);else display(draftModel.pose);}
  catch(e){restoreDocument();throw e;}
  notify('草案预览 · 基于 rev '+draft.baseRevision);
  return {baseRevision:draft.baseRevision,revision:draft.revision,report};
}
function loadProject(m) {
  pause();const next=documentSession(m);
  // Stage a full mount while the existing asset is still available to roll back on invalid rig data.
  const old=session, oldDrawing=drawing;
  try {session=next;rebuild();} catch(e) {session=old;drawing=oldDrawing;if(oldDrawing)$('drawing').replaceChildren(oldDrawing.svg);throw e;}
  const w=m.workspace??{};selected=w.selected??m.inspection?.selected??[...session.index].find(([,n])=>n[0]==='path')?.[0];
  pointIndex=w.point??m.inspection?.point??0;time=w.time??0;mode=w.mode??'pose';
  $('docTitle').textContent=m.title;$('workTitle').textContent=m.title;document.title=m.title+' · SVG Live2D Studio';
  $('viewLabel').textContent=editor?'头部工作区':'动画回放';if(!m.rig.bone)$('viewLabel').textContent='SVG 工作区';
  timelineSettings();refreshPanels();
  controls();if(mode==='animation')seek(time);else display(m.pose);
  inspector();layers();historyState();notify(m.source.name+'  ·  SVG');
  if(w.playing===true&&mode==='animation'&&document.body.dataset.live!=='true')play();
}
$('search').oninput=layers;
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
$('editMode').onclick=()=>{showHandle=!showHandle;$('editMode').setAttribute('aria-pressed',showHandle);$('editMode').textContent=showHandle?'隐藏控制点':'显示控制点';updateHandle();};
$('point').onchange=()=>{pointIndex=parseInt($('point').value)||0;inspector();};
$('applyPoint').onclick=safe(()=>dispatch({op:'point',id:selected,index:pointIndex,x:$('px').valueAsNumber,y:$('py').valueAsNumber}));
$('applyStyle').onclick=safe(()=>dispatch({op:'style',id:selected,name:'fill',value:$('fill').value.trim()}));
$('swatch').oninput=()=>{$('fill').value=$('swatch').value;};
$('drawing').onclick=e=>{
  if(editor&&!playing){const id=pickedSource(drawing.svg,e,session.index);if(id)selectPath(id);}
};
$('handle').onpointerdown=e=>{
  e.preventDefault();const handle=$('handle');handle.setPointerCapture(e.pointerId);
  let last;
  const move=e=>{
    const point=new DOMPoint(e.clientX,e.clientY),mat=drawing.svg.getElementById(selected).getScreenCTM();
    last=point.matrixTransform(mat.inverse());const shown=point.matrixTransform($('handles').getScreenCTM().inverse());
    handle.setAttribute('cx',shown.x);handle.setAttribute('cy',shown.y);$('px').value=last.x.toFixed(2);$('py').value=last.y.toFixed(2);
  };
  const end=e=>{handle.onpointermove=handle.onpointerup=handle.onpointercancel=null;
    if(last&&e.type==='pointerup')safe(()=>dispatch({op:'point',id:selected,index:pointIndex,x:+last.x.toFixed(2),y:+last.y.toFixed(2)}))();
    inspector();
  };
  handle.onpointermove=move;handle.onpointerup=end;handle.onpointercancel=end;
};
document.addEventListener('keydown',e=>{
  if(!editor||!(e.ctrlKey||e.metaKey)||!['z','y'].includes(e.key.toLowerCase())||/^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName))return;
  e.preventDefault();safe(()=>dispatch({op:e.key.toLowerCase()==='y'||e.shiftKey?'redo':'undo'}))();
});
// The antialiasing apron of a deformed SVG surface uses device pixels.
// A paused pose also needs its screen-space clips refreshed after a layout change.
new ResizeObserver(([entry])=>{
  if(report&&!playing&&entry.contentRect.width>0&&entry.contentRect.height>0)display(report.pose,displayOptions);
}).observe($('board'));
loadProject(JSON.parse($('project').textContent));
if(editor){
  const ctx={model:()=>session.model,index:()=>session.index,selected:()=>selected,svg:()=>drawing.svg,
    inspectGeometry:()=>{pause();return drawing.draw(report.pose,{animation:mode==='animation',time,inspectGeometry:true});},
    select:selectPath,dispatch,notify,saveAs,preview:previewCommand,restore:restoreDocument,seek:s=>setTransport(s,false)};
  for(const mount of [mountAuthoringPanel,mountVectorPanel,mountModelingPanel,mountMotionPanel,mountStructurePanel,mountExposurePanel,mountResourcePanel,mountInteropPanel,mountProjectPanel]){
    const host=document.createElement('div');$('tools').append(host);panels.push(mount({...ctx,host}));
  }
}
window.studio={dispatch,inspect:id=>session.inspect(id),resources:uri=>resourceInfo(session.model,uri),exposure:rule=>analyzeExposure(session.model,rule),previewCommand,discardPreview:restoreDocument,load:loadProject,snapshot,seek:s=>{pause();return seek(s);},play,pause,observe:()=>structuredClone(report),
  preview:(values,options={})=>{pause();return display({...session.model.pose,...checkedPose(session.model.rig,values)},options);},
  select:selectPath,source:()=>svgXml(session.model.source.svg)};
if(document.body.dataset.live==='true'){
  $('open').hidden=true;
  sendLive=connectLive({
    currentRevision:()=>session.model.revision, notify,
    replace:m=>{
      const running=playing, poseChanged=JSON.stringify(session.model.pose)!==JSON.stringify(m.pose);
      m.workspace={time,mode:poseChanged?'pose':mode,selected,point:pointIndex};
      loadProject(m);if(running&&!poseChanged)play();
      notify('已同步到本地工程');
    },
    transport:c=>{
      pause();
      if(c.mode==='pose'){mode='pose';time=0;display(session.model.pose);return;}
      const sampled=c.playing?playbackTime(session.model,c.time+(Date.now()-c.stamp)/1000):{time:c.time,ended:false};
      seek(sampled.time);if(c.playing&&!sampled.ended)play();
    }
  });
}else if(!editor&&session.model.workspace?.playing===undefined)play();
