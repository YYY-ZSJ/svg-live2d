import {importSvgFile,readProjectFile} from './import-browser.mjs';
import {documentSession} from './model.mjs';
import {faceRecipe} from './face-recipe.mjs';
import {scriptJson} from './release-document.mjs';
import {download,saveFrames} from './stream-view.mjs';
import {labProject,openTake,repairTake,takeMarks} from './take-lab-model.mjs';
import {takePlayer} from './take-lab-player.mjs';
import {takeTrace} from './take-lab-trace.mjs';

const el=id=>document.getElementById(id);
const shell=document.documentElement.cloneNode(true);
const profile=JSON.parse(el('profile').textContent);
for(const key of ['profile','model'])shell.querySelector('#'+key).textContent='';
el('profile').textContent='';
const trace=takeTrace(),player=takePlayer(trace.observe,notify);
let initial,base,take,patch;

function notify(message){
  el('note').textContent=message;el('note').hidden=!message;
}
function guarded(action){
  return async()=>{
    notify('');
    try{await action();}
    catch(error){notify(error.at?error.at+' · '+error.message:error.message);}
  };
}
function bounds(from,to){
  el('from').value=from;el('to').value=to;
}
function marks(report){
  const host=el('marks');host.replaceChildren();
  const items=report?takeMarks(report):[];
  for(const {label,range,anchors} of items){
    const button=document.createElement('button'),time=document.createElement('time');
    button.textContent=label;
    time.textContent=range.map(n=>n.toFixed(3)).join(' – ')+' s';
    button.append(time);host.append(button);
    button.onclick=()=>{
      notify('');
      for(const b of host.children)b.setAttribute('aria-current',String(b===button));
      player.seek((range[0]+range[1])/2);
      if(anchors)bounds(...anchors);
      const hint=label==='采样空档'?'空档内显示回编插值，没有实际采样。':'已定位。请自行选择起点和终点。';
      el('notice').textContent=anchors?'已选中前后有效采样。':hint;
    };
  }
  el('count').textContent=report?report.frames+' 帧':'等待录制';
  let status='现在可播放工程主轴。要对比返修，请打开当前角色的录制 JSON。';
  if(report){
    const {tracking,gaps}=report;
    status='未记录跟踪状态。静止或采样空档无法判定失跟。';
    if(tracking)status=tracking.states.includes('tracked')?'跟踪中断 '+tracking.missing.count+' 段。':'录制中无有效面部跟踪采样。';
    if(gaps.count)status+='采样空档 '+gaps.count+' 处。';
  }
  el('status').textContent=status;
}

function show(model,recording,result,at=0){
  const original=recording?.model??model;
  player.open(original,result?.model??original,recording,at);
  base=model;take=recording;patch=result;
  el('name').textContent=model.title;
  el('leftTitle').textContent=take?'原录制':'工程主轴';
  el('rightTitle').textContent=patch?'修补预览':'未修补';
  el('notice').textContent='';
  for(const key of ['from','to','setFrom','setTo','drivePendulums','project','page','raw'])el(key).disabled=!take;
  el('drivePendulums').checked=patch?.repair.drivePendulums??true;
  el('clear').disabled=!patch;
  for(const key of ['from','to'])el(key).max=take?.duration??0;
  const anchors=take?.report.tracking?.missing.anchors?.find(Boolean);
  if(patch)bounds(patch.summary.from,patch.summary.to);
  else if(anchors)bounds(...anchors);
  else bounds('','');
  el('context').textContent=patch?patch.summary.keys+' 个修补键':'等待选择';
  el('recordingId').textContent=take?'当前录制片段 · '+take.summary.id:'';
  el('recipe').textContent=patch?JSON.stringify({performance:{repair:patch.repair}}):'暂无修补。';
  marks(take?.report);
  trace.open(take,patch,player.seek);
}

function restore(){
  const recording=profile.frames?openTake(initial,profile.frames):null;
  const fixed=profile.repair?repairTake(recording,profile.repair):null;
  const mid=fixed?(fixed.summary.from+fixed.summary.to)/2:0;
  show(initial,recording,fixed,profile.at??mid);
}

async function loadFile(){
  const file=el('file').files[0];
  if(!file)return;
  el('file').value='';
  el('reset').disabled=el('open').disabled=true;
  try{
    const data=await readProjectFile(file);
    if(Array.isArray(data))show(base,openTake(base,data));
    else show(labProject(data));
  }finally{el('reset').disabled=el('open').disabled=false;}
}

function bridge(){
  const repair={from:el('from').valueAsNumber,to:el('to').valueAsNumber,channels:trace.selected()};
  if(!el('drivePendulums').checked)repair.drivePendulums=false;
  const next=repairTake(take,repair);
  show(base,take,next,(repair.from+repair.to)/2);
}

function savePage(){
  const data={frames:take.frames,repair:patch?.repair,at:player.time};
  const actor=shell.querySelector('#model'),state=shell.querySelector('#profile');
  actor.textContent=scriptJson(base);state.textContent=scriptJson(data);
  try{
    const file=new Blob(['<!doctype html>\n',shell.outerHTML],{type:'text/html;charset=utf-8'});
    download(file,'录制对照.html');
  }finally{actor.textContent=state.textContent='';}
}

async function start(){
  if(profile.example){
    const {svg,head}=profile.example;
    const file=new File([svg],'巡夜猫.svg',{type:'image/svg+xml'});
    const session=documentSession(await importSvgFile(file));
    session.dispatch(faceRecipe(session,head).command);
    initial=labProject(session.model);
  }else{
    initial=labProject(JSON.parse(el('model').textContent));
    el('reset').textContent='恢复初始';
  }
  el('model').textContent='';
  restore();
  el('reset').onclick=guarded(restore);
  el('open').onclick=()=>{player.pause();el('file').click();};
  el('file').onchange=guarded(loadFile);
  for(const [button,target] of [['setFrom','from'],['setTo','to']]){
    el(button).onclick=()=>{
      player.pause();
      el(target).value=Number(player.time.toFixed(9));
    };
  }
  el('bridge').onclick=guarded(bridge);
  el('clear').onclick=guarded(()=>show(base,take,null,player.time));
  el('project').onclick=guarded(()=>download(patch?.model??take.model,'录制工程.svgrig.json'));
  el('page').onclick=guarded(savePage);
  el('raw').onclick=guarded(()=>saveFrames(take.frames));
}
guarded(start)();
