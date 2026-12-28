import {mouthBinding,mouthFrame,editMouth,visemeFile} from './viseme-bake.mjs';
import {readVisemes,mouthChannels} from './viseme-cues.mjs';
import {mouthWave} from './viseme-wave.mjs';
import {mouthControls,mouthPanel} from './viseme-fields.mjs';
import {audioClip} from './performance-wav.mjs';

export function mountVisemes(host,context){
  host.innerHTML=mouthPanel;
  const {model,dispatch,notify,saveAs,seekClip,auditionClip}=context;
  const get=k=>host.querySelector('[data-perf="'+k+'"]'),text=k=>get(k).value.trim();
  const find=m=>m.animation.clips?.find(c=>c.id===text('cueId'));
  const note=s=>get('mouthInfo').textContent=s;
  const warn=e=>{note(e.message);notify(e.message);};
  const safe=fn=>(...args)=>{try{fn(...args)?.catch?.(warn);}catch(e){warn(e);}};
  let time=0,clip,binding,times=[],draft;
  const trying=()=>draft?.active();
  const owner=()=>trying()?draft.model:model();
  function channels(){
    if(!text('cueParams'))return;
    const names=text('cueParams').split(/[,，]/).map(k=>k.trim());
    if(names.length!==4||names.includes(''))throw Error('请依次填写开、宽、圆、闭四个参数 ID');
    return Object.fromEntries(mouthChannels.map((k,i)=>[k,names[i]]));
  }
  const controls=mouthControls(get,safe((values,quick)=>{
    const overrides=Object.fromEntries(mouthChannels.map(k=>[binding[k],values[k]]));
    seekClip(clip.id,time,quick,overrides,owner());
  }));
  function select(at){
    const values=mouthFrame(owner(),clip,binding,at);
    controls.set(values);time=at;wave.select(at);
    get('moment').value=at;get('prev').disabled=!times.some(t=>t<at);get('next').disabled=!times.some(t=>t>at);
    get('fix').textContent=times.includes(at)?'修改此处':'在此打键';
    get('fix').disabled=!!trying();
    get('deleteMouth').disabled=!!trying()||!times.includes(at);
  }
  const choose=safe((at,quick=false)=>{select(at);seekClip(clip.id,time,quick,undefined,owner());});
  async function edit(change){
    if(trying())throw Error('请先生成口形或取消试演');
    const command=editMouth(model(),clip,binding,{time,...change});
    context.pause();await dispatch(command);
    choose(change.to??time);
  }
  const wave=mouthWave(get,{choose,move:(time,to)=>edit({time,to}),notify});
  function refresh(){
    if(draft&&!trying()){draft=null;get('changes').textContent='';}
    if(!get('visemes').open)return;
    get('cancelMouth').disabled=!draft;
    const m=owner(),id=text('cueId');
    const takes=(m.animation.clips??[]).filter(c=>c.performance?.kind!=='expression');
    get('takes').replaceChildren(new Option('新建片段',''),...takes.map(c=>new Option((audioClip(c)?'♫ ':'')+c.label,c.id)));
    clip=find(m);
    get('takes').value=clip?id:'';
    get('cueTime').disabled=!!clip;
    if(clip)get('cueTime').value=clip.duration;
    get('adjust').hidden=true;
    try{
      binding=mouthBinding(m,channels(),clip);
      if(!clip){note('可导入时间戳，或先新建声音片段。');return;}
      time=Math.min(time,clip.duration);
      get('adjust').hidden=false;
      times=wave.load(m,clip,binding,time);select(time);
      note((draft?'试演 · ':'')+times.length+' 处 · '+Object.values(binding).join(' / '));
    }catch(err){note(err.message);}
  }
  function cancel(){
    if(!draft)return;
    draft.cancel();draft=null;
    get('changes').textContent='';refresh();
  }
  function target(id){
    context.stopAudition();cancel();time=0;
    get('cueId').value=id;
    if(!find(model()))get('cueTime').value='';
    refresh();get('inputCues').open=!clip;
  }
  function plan(){
    const m=model(),id=text('cueId'),old=find(m),channelsMap=mouthBinding(m,channels(),old);
    const duration=old?.duration??(text('cueTime')?get('cueTime').valueAsNumber:undefined);
    const input=text('cues'),options={duration,transition:get('transition').valueAsNumber};
    const data=readVisemes(input,options);
    const commands=[{op:'viseme-bake',id,duration:data.duration,channels:channelsMap,cues:input,transition:options.transition}];
    if(get('place').checked){
      const layer=id+'-mouth';
      if(data.duration>m.animation.duration)throw Error('请先延长主时间轴');
      if(m.animation.layers?.some(l=>l.id===layer||l.clip===id))throw Error('已有引用或同名混合层，请取消添加到主轴');
      commands.push({op:'motion-layer',id:layer,clip:id,end:data.duration});
    }
    const names=Object.values(channelsMap).filter(k=>old?.tracks[k]);
    return {op:{op:'batch',commands,expectRevision:m.revision},source:data.source,names};
  }
  function preview({op,names,source}){
    cancel();
    draft={...context.preview(op),op};
    refresh();choose(time);
    get('changes').textContent=source+' · '+times.length+' 处。'+(names.length?'将覆盖 '+names.join(' / ')+'。':'新增四轨。')+'试听后点击生成，或取消试演。';
  }
  get('tryMouth').onclick=safe(()=>preview(plan()));
  get('cancelMouth').onclick=cancel;
  get('bake').onclick=safe(async()=>{
    const p=plan();
    if(p.names.length&&(!trying()||JSON.stringify(draft.op)!==JSON.stringify(p.op)))return preview(p);
    context.pause();await dispatch(p.op);
    draft=null;get('place').checked=false;refresh();choose(time);
    get('changes').textContent=p.source+' · 已生成四条参数轨，可撤销。';
  });
  get('saveMouth').onclick=safe(()=>saveAs(clip.id+'.visemes.json',JSON.stringify(visemeFile(clip,binding)),'application/json'));
  get('cueFile').onchange=safe(async e=>{
    const file=e.target.files[0];if(!file)return;
    const raw=await file.text();if(file!==e.target.files[0])return;
    cancel();get('cues').value=raw;e.target.value='';
    get('changes').textContent=file.name+' · 等待试演';
  });
  get('takes').onchange=e=>target(e.target.value);
  get('cueId').onchange=e=>target(e.target.value.trim());
  get('cueParams').onchange=()=>{context.stopAudition();cancel();refresh();};
  for(const k of ['cues','transition','place','cueTime'])get(k).oninput=cancel;
  get('moment').onchange=e=>choose(e.target.valueAsNumber);
  get('moment').onkeydown=e=>{if(e.key==='Enter')e.target.blur();};
  get('prev').onclick=()=>choose(times.findLast(t=>t<time));
  get('next').onclick=()=>choose(times.find(t=>t>time));
  get('fix').onclick=safe(()=>edit({values:controls.read()}));
  get('resetMouth').onclick=()=>choose(time);
  get('deleteMouth').onclick=safe(()=>edit({remove:true}));
  get('stop').onclick=()=>choose(time);
  const listen=(from,to)=>auditionClip(owner(),clip.id,from,to,wave.cursor);
  get('hear').onclick=safe(()=>listen(Math.max(0,time-.2),Math.min(time+.5,clip.duration)));
  get('all').onclick=safe(()=>listen(0,clip.duration));
  get('visemes').ontoggle=()=>{
    if(!get('visemes').open){context.stopAudition();cancel();return;}
    if(!find(model())&&text('cueId')==='speech')target(model().animation.clips?.find(audioClip)?.id??'speech');
    else refresh();
  };
  refresh.observe=()=>{if(draft&&!draft.active())refresh();};
  return refresh;
}
