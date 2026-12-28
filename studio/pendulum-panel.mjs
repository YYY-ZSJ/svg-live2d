import {pendulumPresets,pendulumPreset,pendulumCommand} from './pendulum-presets.mjs';
import {rodDefaults,segmentOutputs} from './pendulum-planar.mjs';

const channels={angle:'根部转角',x:'根部 X',y:'根部 Y',windX:'风 X',windY:'风 Y',gravityX:'重力 X',gravityY:'重力 Y'};
const outputTypes={angle:'世界转角',relative:'相对上段转角',x:'横向摆幅',y:'纵向摆幅'};
const settings={length:'长度',frequency:'频率 Hz',damping:'阻尼比',mass:'质量',inertia:'惯性 0 至 1',rest:'静止角 °',limit:'相对限角 °'};
const palette=['#008c94','#d07915','#c44c76','#7766cf','#3588c9'];

function field(host,label,key,value,options){
  const row=document.createElement('label'),control=document.createElement(options?'select':'input');
  if(options)for(const [id,title] of Object.entries(options))control.add(new Option(title,id));
  else if(key==='output')control.setAttribute('list','pendulum-params');
  else{control.type='number';control.step='any';}
  control.name=key;control.value=value;row.append(label,control);host.append(row);
}
function read(host){
  return Object.fromEntries([...host.querySelectorAll(':scope > label > [name]')].filter(e=>e.name!=='center'||e.value!=='')
    .map(e=>[e.name,e.type==='number'?e.valueAsNumber:e.value.trim()]));
}
function meter(canvas,status){
  const history=[],ctx=canvas.getContext('2d');
  return (ids,pose)=>{
    if(!pose){history.length=0;status.textContent='';}
    else{
      const values=ids.map(id=>pose[id]??0);
      status.textContent=values.map((v,i)=>ids[i]+' '+v.toFixed(2)).join('  ·  ');
      history.push(values);
      if(history.length>canvas.width/2)history.shift();
    }
    const mid=canvas.height/2,scale=(mid-4)/Math.max(1,...history.flat().map(Math.abs));
    ctx.clearRect(0,0,canvas.width,canvas.height);
    ctx.fillStyle='#9999';ctx.fillRect(0,mid,canvas.width,1);
    ids.forEach((_,i)=>{
      ctx.beginPath();ctx.lineWidth=2;ctx.strokeStyle=palette[i%palette.length];
      history.forEach((row,j)=>ctx.lineTo(canvas.width-(history.length-j)*2,mid-(row[i]??0)*scale));
      ctx.stroke();
    });
  };
}

export function mountPendulumPanel({host,model,preview,previewWarmup,restore,playRange,observe,dispatch,notify}){
  const panel=document.createElement('details');
  panel.innerHTML=`<summary>多段摆链与发饰跟随</summary>
    <label>编辑摆链<select data-chain></select></label><label>摆链名称<input data-id></label>
    <label>部位<select data-preset></select></label><label>输入参数<select data-source></select></label>
    <label>预设段数<input data-count type="number" min="1" max="12"></label>
    <button data-create>套用部位预设</button><small data-note></small>
    <div data-form hidden>
      <label>初态<select data-mode><option value="cycle">沿上一循环预热</option><option value="rest">首帧静置预热</option></select></label>
      <label>预热秒数<input data-warm type="number" min="0" max="30" step="0.1"></label>
      <label>混合强度参数<select data-mix></select></label>
      <details><summary>外力与输入</summary><div data-force></div><div data-inputs></div><button data-add>增加输入通道</button></details>
      <datalist id="pendulum-params"></datalist><div data-rods></div>
      <small>同一段可输出多个参数，移除全部输出可作为中间段。缺少的参数随摆链一起创建。右和下为正方向。</small>
      <button data-preview>循环试放</button><button data-heat>在当前姿态预热</button><button data-zero>复位至静止</button>
      <canvas width="480" height="110" style="width:100%;display:block" aria-label="最近 240 次输出采样"></canvas>
      <output data-live></output><button data-save>保存摆链</button>
    </div><button data-back>退出试放</button><button data-remove>解除摆链</button>`;
  host.append(panel);
  const el=key=>panel.querySelector('[data-'+key+']');
  const run=fn=>async()=>{try{await fn();}catch(e){notify(e.message);}};
  const trace=meter(panel.querySelector('canvas'),el('live'));
  const parameters=()=>Object.keys(model().rig.parameters);
  const rows=key=>[...el(key).children].map(read);
  const chosen=()=>model().rig.pendulums?.find(c=>c.id===el('chain').value);
  for(const [id,{title}] of Object.entries(pendulumPresets))el('preset').add(new Option(title,id));
  el('preset').value='locks';
  function addInput(i){
    const box=document.createElement('fieldset'),remove=document.createElement('button');
    field(box,'来源','parameter',i.parameter,Object.fromEntries(parameters().map(id=>[id,id])));
    field(box,'通道','channel',i.channel,channels);
    field(box,'倍数','gain',i.gain);field(box,'中心值（留空取默认）','center',i.center??'');
    remove.textContent='移除输入';remove.onclick=()=>box.remove();box.append(remove);el('inputs').append(box);
  }
  function addOutput(box,{output='',channel='angle',gain=1}={}){
    const row=document.createElement('fieldset'),remove=document.createElement('button');
    field(row,'输出参数','output',output);field(row,'输出量','channel',channel,outputTypes);
    field(row,'输出倍数','gain',gain);
    remove.textContent='移除此路输出';remove.onclick=()=>{row.remove();trace([]);};
    row.append(remove);box.append(row);
  }
  function readRod(box){
    const outputs=[...box.querySelectorAll('fieldset')].map(read);
    return {...read(box),...(outputs.length===1?outputs[0]:{outputs})};
  }
  function addRod(record,i){
    const box=document.createElement('details'),title=document.createElement('summary'),s={...rodDefaults,...record};
    title.style.color=palette[i%palette.length];title.textContent='第 '+(i+1)+' 段 · '+(segmentOutputs(record).map(r=>r.output).join(' / ')||'中间段');box.append(title);
    for(const [k,label] of Object.entries(settings))field(box,label,k,s[k]);
    const outputs=document.createElement('div'),add=document.createElement('button');
    segmentOutputs(record).forEach(row=>addOutput(outputs,row));
    add.textContent='增加一路输出';add.onclick=()=>{addOutput(outputs);trace([]);};
    box.append(outputs,add);el('rods').append(box);
  }
  function fill(c){
    trace([]);el('form').hidden=false;el('note').textContent='';
    el('mode').value=c.initial??'rest';el('warm').value=c.warmup??(c.initial==='cycle'?3:0);
    el('mix').value=c.mixParameter??'';el('count').value=c.segments.length;
    for(const key of ['force','inputs','rods'])el(key).replaceChildren();
    for(const channel of ['windX','windY','gravityX','gravityY']){
      const vector=c[channel.slice(0,-1)];field(el('force'),channels[channel],channel,vector[channel.endsWith('X')?0:1]);
    }
    c.inputs.forEach(addInput);c.segments.forEach(addRod);refresh.observe(observe());
  }
  function load(){
    const c=chosen();trace([]);el('remove').disabled=!c;el('id').value=c?.id??'hair';
    el('source').value=c?.inputs?.[0]?.parameter??c?.input??el('source').value;
    el('count').value=c?.segments.length??pendulumPresets[el('preset').value].count;
    if(c?.solver==='planar')return fill(c);
    el('form').hidden=true;
    el('note').textContent=c?'当前是单轴弹簧。套用预设可沿用输出，保存后切换到二维摆链。':'先选择参数和预设，套用后可逐段调整。';
  }
  function command(){
    const f=read(el('force')),chain={id:el('id').value.trim(),solver:'planar',initial:el('mode').value,
      warmup:el('warm').valueAsNumber,wind:[f.windX,f.windY],gravity:[f.gravityX,f.gravityY],
      inputs:rows('inputs'),segments:[...el('rods').children].map(readRod)};
    if(el('mix').value)chain.mixParameter=el('mix').value;
    if(chain.id!==el('chain').value&&model().rig.pendulums?.some(c=>c.id===chain.id))throw Error('名称已占用，请从列表选择要修改的摆链');
    return pendulumCommand(model(),chain);
  }
  function refresh(){
    const chosenId=el('chain').value,source=el('source').value,opts=()=>parameters().map(id=>new Option(id,id));
    el('chain').replaceChildren(new Option('新建',''),...(model().rig.pendulums??[]).map(c=>new Option(c.id,c.id)));
    el('chain').value=chosenId;if(!el('chain').value)el('chain').selectedIndex=0;
    el('source').replaceChildren(...opts());if(parameters().includes(source))el('source').value=source;
    el('mix').replaceChildren(new Option('始终生效',''),...opts());
    panel.querySelector('datalist').replaceChildren(...opts());load();
  }
  refresh.observe=report=>{
    if(panel.open&&!el('form').hidden&&report)trace([...el('rods').querySelectorAll('[name=output]')].map(e=>e.value),report.pose);
  };
  el('chain').onchange=load;
  el('preset').onchange=()=>{el('count').value=pendulumPresets[el('preset').value].count;};
  el('create').onclick=run(()=>fill(pendulumPreset(model(),{id:el('id').value.trim(),preset:el('preset').value,
    count:el('count').valueAsNumber,parameter:el('source').value,outputs:chosen()?.segments.map(s=>s.outputs??s.output)})));
  el('add').onclick=()=>addInput({parameter:el('source').value,channel:'windX',gain:150});
  el('preview').onclick=run(()=>{preview(command());trace([]);playRange(0,model().animation.duration);});
  for(const key of ['zero','heat'])el(key).onclick=run(()=>{preview(command());previewWarmup(key==='zero'?0:el('warm').valueAsNumber);});
  el('save').onclick=run(async()=>{const id=el('id').value.trim();await dispatch(command());el('chain').value=id;load();});
  el('remove').onclick=run(()=>dispatch({op:'pendulum.remove',id:el('chain').value}));
  el('back').onclick=restore;
  refresh();return refresh;
}
