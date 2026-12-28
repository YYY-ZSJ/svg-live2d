import {faceMapping,autoRoutes} from './face-response.mjs';
import {responsePanel,reading} from './stream-response.mjs';
import {streamSettings,checkedSettings,maxProfileBytes} from './stream-settings.mjs';
import {createInstance} from './web-runtime.mjs';

export const labels={yaw:'左右转头',pitch:'上下点头',roll:'侧倾',gazeX:'横向视线',gazeY:'纵向视线',
  blink:'双眼闭合',blinkL:'左眼闭合',blinkR:'右眼闭合',mouth:'张嘴',smile:'微笑',
  wide:'展唇',round:'圆唇',closed:'闭唇',brow:'眉毛'};

const el=id=>document.getElementById(id);
function bindSettings(parameters,read,write,notify){
  const gain=el('gain'),smooth=el('smooth'),mirror=el('mirror'),file=el('presetFile');
  el('saveMap').onclick=()=>{
    const data=streamSettings(parameters,{...read(),mirror:mirror.checked,smoothMs:+smooth.value,gain:+gain.value});
    download(data,'stream-settings.json');
  };
  function load(profile){
    const data=checkedSettings(parameters,profile);
    write(data);
    mirror.checked=data.mirror;gain.value=data.gain;smooth.value=data.smoothMs;
    gain.oninput?.();smooth.oninput?.();
  }
  el('loadMap').onclick=()=>file.click();
  file.onchange=async()=>{
    const input=file.files[0];
    if(!input)return;
    file.value='';
    try{
      if(input.size>maxProfileBytes)throw Error('设置文件超过 64 KB');
      load(JSON.parse(await input.text()));
      notify('已读取通道映射和跟随设置');
    }catch(error){notify('读取失败，保留原设置。'+error.message);}
  };
  return load;
}

export function mappingPanel(parameters,driver,notify,profile){
  const panel=el('map'),controls={},readings={};
  let state,active;
  function write({map,links=[]}){
    driver.map(map,links);
    state={map,links};
    active=new Set([...Object.values(map).filter(Boolean),...links.map(l=>l.target)]);
    for(const [k,select] of Object.entries(controls)){
      select.value=map[k]??'';
      for(const o of select.options)o.disabled=active.has(o.value)&&o.value!==select.value;
    }
    el('count').textContent=active.size?'已匹配 '+active.size+' 项':'请选择对应参数';
    editor.refresh(state);
  }
  function change(next){
    try{
      write(streamSettings(parameters,next));
      el('note').hidden=true;
    }catch(error){notify('未应用。'+error.message);}
  }
  const editor=responsePanel(parameters,labels,change);
  for(const [key,name] of Object.entries(labels)){
    const label=document.createElement('label'),select=document.createElement('select');
    label.textContent=name;
    select.add(new Option('不驱动',''));
    for(const id of Object.keys(parameters))select.add(new Option(id,id));
    select.onchange=()=>{
      const map={...state.map,[key]:select.value};
      const links=state.links.filter(r=>r.target!==state.map[key]);
      if(key==='mouth')links.push(...autoRoutes(parameters,map));
      change({map,links});
      select.value=state.map[key]??'';
    };
    select.dataset.channel=key;controls[key]=select;
    const value=document.createElement('span');
    value.setAttribute('aria-hidden','true');value.dataset.reading=key;value.textContent='—';
    readings[key]=value;label.append(select,value);panel.append(label);
  }
  const reset=()=>{
    const map=faceMapping(parameters);
    write(streamSettings(parameters,{map,links:autoRoutes(parameters,map)}));
  };
  el('reset').onclick=reset;
  const load=bindSettings(parameters,()=>state,write,notify);
  if(profile)load(profile);else reset();
  function showValues(pose,inputs){
    for(const [name,select] of Object.entries(controls))reading(readings[name],pose[select.value]);
    editor.update(pose,inputs);
  }
  return {showValues,targets:()=>[...active]};
}

export function transparentWindow(model,canvas){
  let target,actor,surface;
  function dispose(){
    actor?.dispose();actor=null;surface=null;
    if(target&&!target.closed)target.close();
    target=null;
  }
  function open(time){
    if(target&&!target.closed){target.focus();return;}
    target=window.open('','_blank','popup,width=720,height=720');
    if(!target)throw Error('请允许本机直播台打开透明窗口');
    const doc=target.document;
    doc.title='透明输出 · '+model.title;
    doc.body.style.cssText='margin:0;height:100dvh;overflow:hidden;background:transparent';
    if(canvas){
      const copy=doc.createElement('canvas');
      copy.style.cssText='width:100%;height:100%;object-fit:contain';
      doc.body.append(copy);surface=copy.getContext('2d');
    }else{
      actor=createInstance(model,{host:doc.body});actor.update(time);
    }
    target.addEventListener('pagehide',()=>{actor?.dispose();actor=null;surface=null;target=null;},{once:true});
  }
  function draw(pose,dt){
    if(!target)return;
    if(target.closed){dispose();return;}
    if(surface){
      const copy=surface.canvas;
      if(copy.width!==canvas.width||copy.height!==canvas.height){
        copy.width=canvas.width;copy.height=canvas.height;
      }
      surface.globalCompositeOperation='copy';
      surface.drawImage(canvas,0,0);
      return;
    }
    actor.input('follow',pose);actor.update(dt);
  }
  return {open,draw,dispose};
}

export function saveFrames(frames){
  if(frames.length<2)throw Error('录制时间太短');
  // A long take may exceed the browser's single-string limit.
  const parts=['['],block=256;
  for(let i=0;i<frames.length;i+=block){
    if(i)parts.push(',');
    parts.push(new Blob([JSON.stringify(frames.slice(i,i+block)).slice(1,-1)]));
  }
  parts.push(']');
  download(new Blob(parts,{type:'application/json'}),'follow-'+Date.now()+'.json');
}

export function download(data,name){
  const a=document.createElement('a');
  a.download=name;
  a.href=URL.createObjectURL(data instanceof Blob?data:new Blob([JSON.stringify(data)],{type:'application/json'}));
  a.click();setTimeout(()=>URL.revokeObjectURL(a.href),10000);
}
