import {soundCommand} from './performance-clips.mjs';
import {audioClip} from './performance-wav.mjs';
import {readBase64File} from './import-browser.mjs';

export function mountSoundPanel(host,{model,exportPose,dispatch,seek,notify}){
  host.innerHTML=`<details data-sound><summary>独立音效与配乐</summary>
    <fieldset class="rig-controls">
      <label>本机 WAV<input type="file" data-file accept=".wav,audio/wav"></label>
      <label>声音 ID<input type="text" data-name></label>
      <label>插入秒数<input type="number" step="any" min="0" data-start value="0"></label>
      <button data-now>取当前时间</button><button data-insert>插入独立音效</button>
      <small>原声按文件时长放入主轴，无需绑定口型参数。移动、裁剪、变速和淡入淡出在混合层编辑。</small>
    </fieldset>
    <fieldset class="rig-controls">
      <legend>分轨混音</legend>
      <label>播放层<select data-layer></select></label>
      <div class="coord"><label>音量倍率<input type="number" min="0" max="8" step=".01" data-volume></label>
        <label>左右平衡<input type="number" min="-1" max="1" step=".01" data-pan></label></div>
      <label><input type="checkbox" data-muted>只静音，保留动作</label>
      <button data-update>更新混音</button><button data-locate>定位起点</button>
      <small>平衡 −1 只留左声道，1 只留右声道。0 保留原声像。橙色波形提示可能削波。</small>
    </fieldset>
    <output></output></details>`;
  const el=k=>host.querySelector('[data-'+k+']'),number=k=>el(k).valueAsNumber;
  const status=host.querySelector('output'),list=el('layer'),file=el('file');
  const layer=()=>model().animation.layers?.find(l=>l.id===list.value);
  function populate(){
    const l=layer();
    el('volume').value=l?.volume??1;el('pan').value=l?.pan??0;el('muted').checked=!!l?.muted;
    for(const k of ['update','locate','muted','volume','pan'])el(k).disabled=!l;
    status.textContent=l?l.start.toFixed(3)+' 至 '+l.end.toFixed(3)+' 秒 · '+l.rate+' 倍速':'尚无声音层';
  }
  function refresh(){
    const {clips,layers=[]}=model().animation,previous=list.value;
    const sounds=new Map(clips?.filter(audioClip).map(c=>[c.id,c]));
    const active=layers.filter(l=>sounds.has(l.clip));
    list.replaceChildren(...active.map(l=>new Option(l.id+' · '+sounds.get(l.clip).performance.uri,l.id)));
    if(active.some(l=>l.id===previous))list.value=previous;
    populate();
  }
  list.onchange=populate;
  file.onchange=()=>{
    if(!file.files.length)return;
    const ids=new Set(model().animation.clips?.map(c=>c.id));
    let n=1;while(ids.has('sound-'+n))n++;
    el('name').value='sound-'+n;el('start').value=exportPose().time;
  };
  const action=(k,fn)=>el(k).onclick=async()=>{
    try{await fn();}
    catch(e){status.textContent=e.message;notify(e.message);}
  };
  action('now',()=>{el('start').value=exportPose().time;});
  action('insert',async()=>{
    const m=model(),revision=m.revision,f=file.files[0],id=el('name').value.trim(),start=number('start');
    if(!f||!id)throw Error('请选择 WAV 并指定声音 ID');
    const data=await readBase64File(f);
    if(m!==model()||revision!==m.revision)throw Error('工程已更新，请重新选择插入位置');
    const layer=id+'-sound';
    await dispatch(soundCommand(m,{id,data,start,layer,uri:'sound/'+id+'.wav',label:f.name}));
    file.value='';el('name').value='';refresh();list.value=layer;populate();await seek(start);
  });
  action('locate',()=>seek(layer().start));
  action('update',async()=>{
    await dispatch({op:'motion-layer',id:list.value,volume:number('volume'),pan:number('pan'),muted:el('muted').checked});
    refresh();
  });
  return refresh;
}
