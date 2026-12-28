import {captureTimeline} from './capture-timeline.mjs';
import {recordedClip,recordedTargets} from './motion-bake.mjs';
import {withPathGuides} from './capture-dom.mjs';

function sampleTimeline(model,options){
  const sample=guides=>captureTimeline(model,options,guides);
  return options.bones.length?withPathGuides(model,sample):sample();
}

function recordingPicker({field,model,action,status,cancel}){
  const input=field('recording'),trackFields=['channels','bones','springs'];
  let source,loaded,automatic;
  function readFrames(file){
    if(file!==source){
      source=file;
      loaded=file.text().then(text=>JSON.parse(text));
    }
    return loaded;
  }
  const unchanged=()=>trackFields.every(key=>field(key).value===(automatic?.[key]??''));
  async function detect(force){
    const file=input.files[0];
    if(!file)throw Error('请先选择录制帧 JSON');
    const frames=await readFrames(file);
    if(file!==input.files[0])return;
    const targets=recordedTargets(model(),frames);
    if(force||unchanged()){
      automatic={};
      for(const key of trackFields)automatic[key]=field(key).value=targets[key].join(', ');
    }
    const {channels,bones,springs,unknown}=targets;
    status.textContent=frames.length+' 帧 · 匹配 '+channels.length+' 个参数、'+bones.length+' 根骨、'+springs.length+' 条惯性'+
      (unknown.length?' · 工程无对应项 '+unknown.join('、'):'')+(unchanged()?'':' · 已保留手选轨道');
  }
  input.onchange=()=>{
    cancel();
    if(input.files.length)detect(false).catch(e=>{status.textContent='录制读取失败，'+e.message;});
  };
  action('[data-detect]',async()=>{cancel();await detect(true);});
  function updateExtend(){
    field('extend').disabled=!field('layer').checked||!input.files.length;
  }
  action('[data-clear]',()=>{
    cancel();input.value='';updateExtend();
    if(unchanged())for(const key of trackFields)field(key).value='';
    source=loaded=automatic=null;
  });
  return {input,readFrames,updateExtend};
}

export function mountBakePanel(host,{model,preview,restore,dispatch,notify,seek}){
  host.innerHTML=`<details><summary>约束后烘焙与 SDK 录制</summary>
    <label>新片段 ID<input data-perf="take" value="capture"></label>
    <label>录制帧 JSON（留空采样当前主轴）<input type="file" data-perf="recording" accept=".json"></label>
    <button data-detect>从文件选择轨道</button><button data-clear>清除录制文件</button>
    <label>烘焙起点（秒）<input name="from" type="number" min="0" step="any" value="0"></label>
    <label>烘焙终点（秒）<input name="to" type="number" min="0" step="any"></label>
    <label>烘焙帧率<input name="fps" type="number" min="1" max="240" value="30"></label>
    <label><input type="checkbox" name="protect" checked>加密检查帧间运动，保留瞬移和阶跃</label>
    <label>保留参数 ID（逗号分隔）<input data-perf="channels"></label>
    <label>约束后骨骼 ID<input name="bones" placeholder="逗号分隔"></label>
    <button data-all>选择全部骨骼</button>
    <label>骨骼记录空间<select name="space"><option value="world">世界矩阵</option><option value="local">约束后局部姿态</option></select></label>
    <label>独立 SVG 惯性 ID<input name="springs" placeholder="逗号分隔"></label>
    <label>参数和惯性允许误差<input type="number" data-perf="error" min="0" step="any" value="0.001"></label>
    <label>骨端允许误差（源单位）<input name="boneError" type="number" min="0" step="any" value="0.04"></label>
    <label><input type="checkbox" name="layer">自动添加覆盖层，使用录制姿态</label>
    <label><input type="checkbox" name="extend" disabled>覆盖层过长时延长主轴，保留整段录制</label>
    <button data-preview>试放烘焙结果</button><button data-cancel>取消烘焙预览</button>
    <button data-perf="reduce">建立可编辑片段</button>
    <output aria-label="烘焙统计" style="display:block"></output>
    <label>已有烘焙层<select name="active"></select></label>
    <button data-toggle data-keywords="切回原驱动 使用烘焙层">切回原驱动</button>
    <small>误差按采样帧计算。局部录制含子骨时建议同时选择父链。可在“骨、附件与绘序属性帧”继续编辑。</small></details>`;
  const el=s=>host.querySelector(s),box=el('details'),field=k=>el('[name="'+k+'"],[data-perf="'+k+'"]');
  const number=k=>field(k).valueAsNumber,ids=k=>field(k).value.split(/[，,\s]+/).filter(Boolean);
  const status=el('output'),layers=field('active'),toggle=el('[data-toggle]');
  const selected=()=>model().animation.layers?.find(l=>l.id===layers.value);
  let pending,previousEnd;
  const action=(s,fn)=>el(s).onclick=async()=>{try{await fn();}catch(e){notify(e.message);status.textContent=e.message;}};
  function refresh(){
    pending=null;
    const {duration,clips=[]}=model().animation;
    if(!field('to').value||number('to')===previousEnd)field('to').value=duration;
    previousEnd=duration;
    const id=layers.value,baked=new Set(clips.filter(c=>c.baked).map(c=>c.id));
    const rows=(model().animation.layers??[]).filter(l=>baked.has(l.clip));
    layers.replaceChildren(...rows.map(l=>new Option(l.id,l.id)));
    if(rows.some(r=>r.id===id))layers.value=id;
    layers.onchange();
  }
  function cancel(){
    if(pending)restore();
    pending=null;status.textContent='';
  }
  const {input,readFrames,updateExtend}=recordingPicker({field,model,action,status,cancel});
  async function draft(){
    const m=model(),revision=m.revision,file=input.files[0];
    const recording=file?await readFrames(file):null;
    if(input.files[0]!==file)throw Error('录制文件已更换，请重试');
    const options={id:field('take').value.trim(),channels:ids('channels'),bones:ids('bones'),springs:ids('springs'),
      tolerance:number('error'),boneTolerance:number('boneError'),space:field('space').value,from:number('from'),to:number('to'),fps:number('fps')};
    options.protectChanges=!file&&field('protect').checked;
    const frames=file?recording:sampleTimeline(m,options);
    if(m!==model()||m.revision!==revision)throw Error('工程已更新，请重新采样');
    const clip=recordedClip(m,{...options,frames});
    const keys=(clip.propertyTracks??[]).reduce((n,t)=>n+t.keys.length,0)+Object.values(clip.tracks).reduce((n,k)=>n+k.length,0);
    const start=options.from,finish=start+clip.duration,duration=m.animation.duration;
    const extend=file&&field('layer').checked&&field('extend').checked&&finish>duration;
    const end=extend?finish:Math.min(duration,finish);
    let id='take-'+clip.id;
    while(m.animation.layers?.some(l=>l.id===id))id+='-';
    const layer={op:'motion-layer',id,clip:clip.id,start,end};
    const count=options.protectChanges?Math.ceil((options.to-start)*options.fps-1e-9)+1+' 帧 · '+frames.length+' 采样':frames.length+' 帧';
    const note=extend?'，主轴延长至 '+end.toFixed(3)+' 秒':end<finish?'，现有主轴容纳 '+Math.max(0,end-start).toFixed(3)+' 秒':'';
    return {clip,layer,revision,extend,stats:count+' · '+keys+' 键 · '+clip.duration.toFixed(3)+' 秒'+note};
  }
  function command(take,attach){
    const commands=[take.clip];
    if(attach){
      if(take.extend)commands.push({op:'motion-settings',duration:take.layer.end});
      commands.push(take.layer);
    }
    return {op:'batch',expectRevision:take.revision,commands};
  }
  box.oninput=e=>{
    if(e.target!==layers)cancel();
    updateExtend();
  };
  action('[data-all]',()=>{cancel();field('bones').value=(model().rig.bones??[]).map(b=>b.id).join(', ');});
  action('[data-preview]',async()=>{
    cancel();const take=await draft();
    preview(command(take,true));
    pending=take;status.textContent=take.stats;seek(take.layer.start);
  });
  action('[data-cancel]',cancel);
  action('[data-perf=reduce]',async()=>{
    const take=pending??await draft(),attach=field('layer').checked;
    await dispatch(command(take,attach));
    refresh();status.textContent=take.stats;
    if(attach){layers.value=take.layer.id;layers.onchange();}
  });
  layers.onchange=()=>{toggle.disabled=!selected();toggle.textContent=selected()?.enabled?'切回原驱动':'使用烘焙层';};
  action('[data-toggle]',async()=>{
    const layer=selected();if(!layer)return;
    await dispatch({op:'motion-layer',id:layer.id,enabled:!layer.enabled});refresh();
  });
  box.ontoggle=()=>{if(!box.open)cancel();};refresh();return refresh;
}
