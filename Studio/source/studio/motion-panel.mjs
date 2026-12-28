import {showChannelMix} from './motion-channel-panel.mjs';
import {bindLayerRate} from './motion-layer-input.mjs';
import {layerPlacement} from './motion-layers.mjs';
import {mountEventPanel} from './motion-event-panel.mjs';
import {mountMotionGraph} from './motion-graph.mjs';
import {mountArrangement} from './motion-arrangement.mjs';
import {mountMaterialPanel} from './material-panel.mjs';
import {mountPropertyPanel} from './property-panel.mjs';
import {mountDynamicsPanel} from './dynamics-panel.mjs';

const num = (id,label,step='any')=>`<label>${label}<input data-m="${id}" type="number" step="${step}"></label>`;
const txt = (id,label)=>`<label>${label}<input data-m="${id}" type="text"></label>`;
const selectBox = (id,label)=>`<label>${label}<select data-m="${id}"></select></label>`;
const check = (id,label)=>`<label><input data-m="${id}" type="checkbox"> ${label}</label>`;
const button = (id,label)=>`<button type="button" data-m="${id}">${label}</button>`;
const row = (...controls)=>`<div class="coord">${controls.join('')}</div>`;
const section = (title,body)=>`<details><summary>${title}</summary>${body}</details>`;

function fillOptions(el,entries) {
  const last=el.value;
  el.replaceChildren(...entries.map(([value,label])=>new Option(label,value)));
  if ([...el.options].some(o=>o.value===last)) el.value=last;
}

function seekClipTime(animation,id,time) {
  if (!id) return time;
  const clip=animation.clips.find(c=>c.id===id),{duration}=clip;
  const edge=time===0||time===duration;
  for (const layer of animation.layers??[]) {
    if (!layer.enabled || layer.clip!==id) continue;
    const delta=time-layer.offset, direction=Math.sign(layer.rate);
    let distance=delta*direction;
    if (distance<0 && layer.loop) distance+=Math.ceil(-distance/duration)*duration;
    const global=layer.start+distance/Math.abs(layer.rate);
    // At a repeat the timeline owns only one side. Try the next lap and the
    // final inclusive endpoint before falling back to the isolated clip.
    const candidates=edge&&layer.loop?[global,global+duration/Math.abs(layer.rate),layer.end]:[global];
    for(const at of candidates){
      const hit=layerPlacement(layer,clip,at,animation.duration);
      if(hit&&(!edge||hit.local===time))return at;
    }
  }
}


export function mountMotionPanel({host,model,index,selected,dispatch,notify,svg,seek,seekClip,exportPose}) {
  const clipFields=selectBox('owner','编辑轨道')+selectBox('track','参数')+'<div data-m="channelMix"></div><div data-m="graph"></div><div data-m="keys" aria-label="所选轨道的关键帧"></div>'+
    '<small data-m="preview" role="status"></small>'+
    row(num('time','时间 s'),num('value','参数值'))+selectBox('curve','到下一帧的插值')+txt('bezier','贝塞尔 x₁, y₁, x₂, y₂')+
    row(button('writeKey','写入关键帧'),button('deleteKey','删除帧'))+row(num('to','移至秒数'),button('moveKey','移动帧'));
  const library=txt('clipId','片段 ID')+row(txt('clipLabel','名称'),num('clipDuration','时长 s'))+row(button('writeClip','保存片段'),button('deleteClip','删除片段'));
  const layers=selectBox('layer','混合层')+txt('layerId','层 ID')+selectBox('source','使用片段')+
    row(num('start','起点 s'),num('end','终点 s'))+row(num('offset','片段入口 s'),num('rate','播放速度'))+
    row(selectBox('mode','混合方式'),num('weight','权重'))+row(num('fadeIn','淡入 s'),num('fadeOut','淡出 s'))+num('eventMinWeight','触发事件的最低权重')+
    row(check('repeat','重复片段'),check('enabled','启用'))+
    check('drivePendulums','让本层动作带动摆链')+'<small>取消勾选后仍显示本层姿态，发梢等保留原有惯性。</small>'+
    row(button('writeLayer','保存混合层'),button('deleteLayer','删除层'))+
    row(button('lower','提前混合'),button('raise','延后混合'));
  const spring=selectBox('spring','惯性绑定')+txt('springId','绑定 ID')+txt('target','SVG 对象 ID')+button('useObject','从所选对象读取固定点')+
    row(selectBox('driver','单独驱动参数'),selectBox('kind','运动方式'))+row(selectBox('physicsGroup','物理组'),num('outputWeight','输出权重'))+
    check('linked','随已有发束的固定点和梢点更新')+row(num('rx','固定点 X'),num('ry','固定点 Y'))+
    row(num('tx','梢点 X'),num('ty','梢点 Y'))+row(num('frequency','频率 Hz'),num('damping','阻尼比'))+
    row(num('gain','驱动增益'),num('limit','最大摆幅 °'))+selectBox('initial','初始状态')+row(button('writeSpring','保存惯性'),button('deleteSpring','移除惯性'));
  host.innerHTML=section('时间轴与关键帧',row(num('duration','总时长 s'),check('loop','循环播放'))+button('settings','更新时间轴')+clipFields)+
    '<div data-m="arrangement"></div>'+section('动作片段',library)+section('片段混合',layers)+'<div data-m="events"></div><div data-m="materials"></div><div data-m="properties"></div><div data-m="physicsGroups"></div>'+section('跟随惯性',spring);
  const el=id=>host.querySelector(`[data-m="${id}"]`);
  const refreshEvents=mountEventPanel({host:el('events'),model,dispatch,notify,seek});
  const refreshMaterials=mountMaterialPanel({host:el('materials'),model,selected,dispatch,notify});
  const refreshProperties=mountPropertyPanel({host:el('properties'),model,index,selected,dispatch,notify,exportPose});
  const refreshGroups=mountDynamicsPanel({host:el('physicsGroups'),model,dispatch,notify});
  const val=id=>el(id).value;
  const n=id=>{const x=el(id).valueAsNumber;if(!Number.isFinite(x))throw Error('请填写 '+el(id).parentElement.textContent);return x;};
  const set=(id,v)=>{el(id).value=v??'';};
  const handle=(id,fn)=>{el(id).onclick=async()=>{try{await fn();}catch(e){notify(e.message);}};};
  const issue=async command=>{await dispatch(command);refresh();};
  const via=(id,build)=>handle(id,()=>issue(build()));
  const getId=id=>val(id).trim();
  fillOptions(el('curve'),[['smooth','平滑'],['linear','线性'],['step','保持'],['inverseStep','立即跳至下一值'],['bezier','三次贝塞尔']]);
  fillOptions(el('mode'),[['override','覆盖'],['add','相加']]);
  fillOptions(el('kind'),[['bend','固定整段根部的弯曲'],['rotate','绕固定点旋转']]);
  fillOptions(el('initial'),[['rest','从静止开始'],['cycle','周期稳定状态']]);
  set('bezier','0.42, 0, 0.58, 1');set('time',0);set('value',0);
  function showCurve() {el('bezier').parentElement.hidden=val('curve')!=='bezier';}
  el('curve').onchange=showCurve;showCurve();

  function readGraph(){
    const m=model(),name=val('track'),p=m.rig.parameters[name];if(!p)return null;
    const clip=val('owner')||undefined,owner=m.animation.clips?.find(c=>c.id===clip)??m.animation;
    const keys=owner.tracks[name]??[];
    const relative=['add','multiply'].includes(owner.mix?.channels[name]?.mode);
    let {min,max}=p;
    if(relative){
      min=Math.min(-1,min);max=Math.max(2,max);
      for(const [,v] of keys){min=Math.min(v,min);max=Math.max(v,max);}
    }
    return {revision:m.revision,clip,name,duration:owner.duration,min,max,keys,repeat:p.repeat&&!relative};
  }
  const preview=el('preview');
  refresh.observe=()=>{if(preview.textContent)preview.textContent='';};
  function showKey([time,value,curve='smooth']){
    set('time',time);set('value',value);set('to',time);set('curve',Array.isArray(curve)?'bezier':curve);
    if(Array.isArray(curve))set('bezier',curve.join(', '));showCurve();
    try{
      const id=val('owner'),at=seekClipTime(model().animation,id,time);
      if(at===undefined){
        seekClip(id,time);
        preview.textContent='片段试摆 · '+id+' · '+time+' s。单独预览，保存工程时保留原主轴位置。';
      }else{
        seek(at);
        preview.textContent='主轴混合 · '+at+' s，显示当前启用的动作层。';
      }
    }catch(e){notify(e.message);}
  }
  const graph=mountMotionGraph({host:el('graph'),read:readGraph,dispatch,notify,onSelect:showKey});
  const refreshArrangement=mountArrangement({host:el('arrangement'),model,dispatch,notify,
    onLayer:id=>{set('layer',id);showLayer();},onKey:(clip,name,t)=>{
      set('owner',clip);set('track',name);showKeys();graph.choose(t);showKey(readGraph().keys.find(k=>k[0]===t));
    }});

  function showKeys() {
    const anim=model().animation, clip=anim.clips?.find(c=>c.id===val('owner'));
    const keys=(clip??anim).tracks[val('track')]??[], box=el('keys');box.replaceChildren();
    showChannelMix(el('channelMix'),clip,val('track'),dispatch,notify);
    if (clip) {set('clipId',clip.id);set('clipLabel',clip.label);set('clipDuration',clip.duration);}
    for (const [time,value,curve='smooth'] of keys) {
      const b=document.createElement('button');b.type='button';b.textContent=time+' s';b.title=String(value);
      b.onclick=()=>{graph.choose(time);showKey([time,value,curve]);};
      box.append(b);
    }
    graph.refresh();
  }
  function showLayer() {
    const a=model().animation, layer=a.layers?.find(l=>l.id===val('layer'));
    set('layerId',layer?.id);if(layer)set('source',layer.clip);
    const mix=a.clips?.find(c=>c.id===val('source'))?.mix;
    for (const [id,v] of Object.entries({start:0,end:a.duration,offset:0,rate:1,weight:1,fadeIn:mix?.fadeIn??0,fadeOut:mix?.fadeOut??0,eventMinWeight:0,mode:'override'})) set(id,layer?.[id]??v);
    el('repeat').checked=layer?.loop??mix?.loop??false;el('enabled').checked=layer?.enabled??true;
    el('drivePendulums').checked=layer?.drivePendulums??true;
    el('source').oninput=bindLayerRate(el('rate'),el('offset'),()=>model().animation.clips?.find(c=>c.id===val('source')));
  }
  function showSpring() {
    const s=model().rig.physics?.find(item=>item.id===val('spring'));
    set('springId',s?.id);set('target',s?.target);if(s)set('driver',s.driver);
    set('physicsGroup',s?.group);set('outputWeight',s?.weight??1);
    for (const [id,v] of Object.entries({kind:'bend',frequency:2.2,damping:.48,gain:1,limit:35,initial:'rest'})) set(id,s?.[id]??v);
    el('linked').checked=s?.anchor==='strand';
    const rest=el('linked').checked ? model().rig.strands?.find(item=>item.target===s.target):s;
    set('rx',rest?.root?.[0]);set('ry',rest?.root?.[1]);set('tx',rest?.tip?.[0]);set('ty',rest?.tip?.[1]);
  }
  function refresh() {
    const m=model(),a=m.animation, params=Object.entries(m.rig.parameters).map(([id,p])=>[id,p.label??id]);
    set('duration',a.duration);el('loop').checked=a.loop??true;
    const clips=(a.clips??[]).map(c=>[c.id,c.label||c.id]);
    fillOptions(el('owner'),[['','主时间轴'],...clips]);fillOptions(el('source'),clips);
    fillOptions(el('track'),params);fillOptions(el('driver'),[...params,['','仅用组选定的输入']]);
    fillOptions(el('physicsGroup'),[['','独立输出'],...(m.rig.physicsGroups??[]).map(g=>[g.id,g.label])]);
    fillOptions(el('layer'),[['','新建混合层'],...(a.layers??[]).map(l=>[l.id,l.id])]);
    fillOptions(el('spring'),[['','新建绑定'],...(m.rig.physics??[]).map(s=>[s.id,s.id])]);
    if (!val('clipDuration')) set('clipDuration',a.duration);
    showKeys();showLayer();showSpring();refreshEvents();refreshMaterials();refreshProperties();refreshGroups();refreshArrangement();
  }
  el('source').onchange=()=>{
    const mix=model().animation.clips?.find(c=>c.id===val('source'))?.mix;
    if(!val('layer')){set('fadeIn',mix?.fadeIn??0);set('fadeOut',mix?.fadeOut??0);el('repeat').checked=mix?.loop??false;}
  };
  el('owner').onchange=el('track').onchange=showKeys;el('layer').onchange=showLayer;el('spring').onchange=showSpring;
  via('settings',()=>({op:'motion-settings',duration:n('duration'),loop:el('loop').checked}));
  const keyBase=()=>({name:val('track'),time:n('time'),clip:val('owner')||undefined});
  via('writeKey',()=>({op:'motion-key',...keyBase(),value:n('value'),curve:val('curve')==='bezier'?val('bezier').split(',').map(s=>s.trim()?Number(s):NaN):val('curve')}));
  via('deleteKey',()=>({op:'motion-key-remove',...keyBase()}));via('moveKey',()=>({op:'motion-key-move',...keyBase(),to:n('to')}));
  handle('writeClip',async()=>{const id=getId('clipId');await issue({op:'motion-clip',id,label:getId('clipLabel')||id,duration:n('clipDuration')});set('owner',id);showKeys();});
  via('deleteClip',()=>({op:'motion-clip-remove',id:getId('clipId')}));
  handle('writeLayer',async()=>{
    const id=getId('layerId'),layer=model().animation.layers?.find(l=>l.id===id);
    const command={op:'motion-layer',id,clip:val('source'),mode:val('mode'),enabled:el('enabled').checked,loop:el('repeat').checked,
      ...Object.fromEntries(['start','end','offset','rate','weight','fadeIn','fadeOut','eventMinWeight'].map(k=>[k,n(k)]))};
    const drive=el('drivePendulums').checked;
    if(drive!==(layer?.drivePendulums??true))command.drivePendulums=drive;
    await issue(command);set('layer',id);showLayer();
  });
  via('deleteLayer',()=>({op:'motion-layer-remove',id:getId('layerId')}));
  for (const [ctrl,step] of [['raise',1],['lower',-1]]) via(ctrl,()=>({op:'motion-layer-move',id:val('layer'),to:(model().animation.layers??[]).findIndex(l=>l.id===val('layer'))+step}));
  handle('useObject',()=>{
    const id=selected(), obj=svg()?.getElementById(id);if(!obj?.getBBox)throw Error('请先选择一个绘图对象');
    const strand=model().rig.strands?.find(s=>s.target===id), box=obj.getBBox();
    const root=strand?.root??[box.x+box.width/2,box.y], tip=strand?.tip??[root[0],box.y+box.height];
    el('linked').checked=Boolean(strand);
    set('target',id);set('rx',root[0]);set('ry',root[1]);set('tx',tip[0]);set('ty',tip[1]);
    notify(strand?'已读入工程中的发束固定点与梢点':'已按局部包围框估算固定点和梢点，可在保存前调整');
  });
  handle('writeSpring',async()=>{const id=getId('springId');await issue({op:'physics-set',id,target:getId('target'),driver:val('driver')||null,group:val('physicsGroup')||null,
    weight:n('outputWeight'),kind:val('kind'),anchor:el('linked').checked?'strand':'local',root:[n('rx'),n('ry')],
    ...(val('kind')==='bend'?{tip:[n('tx'),n('ty')]}:{}),initial:val('initial'),...Object.fromEntries(['frequency','damping','gain','limit'].map(k=>[k,n(k)]))});set('spring',id);showSpring();});
  via('deleteSpring',()=>({op:'physics-remove',id:getId('springId')}));
  refresh();return refresh;
}
