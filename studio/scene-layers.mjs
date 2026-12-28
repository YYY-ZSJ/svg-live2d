import {choose,dataURL} from './scene-input.mjs';
import {nextId} from './scene-edit.mjs';
import {newSoundCue,totalFrames} from './scene-model.mjs';
import {landscape} from './scene-landscape.mjs';

export function showBackground(ctx,ui){
  const {film,state,at,edit}=ctx,{shot}=at;
  const {button,options,field,row,text,read}=ui;
  const group=film.groups.find(g=>g.id===shot.background);
  options('group','本幕背景',[['','无背景'],...film.groups.map(g=>[g.id,g.name])],shot.background,id=>{
    edit((f,s)=>{s.background=id;state.layer=0;},'已切换背景组');
  });
  function create(copy,preset){
    edit((f,s)=>{
      const g=preset??(copy?{...group,name:group.name+' · 副本',layers:group.layers.map(p=>({...p}))}:
        {name:'背景 '+(film.groups.length+1),color:'#253956',layers:[]});
      g.id=nextId(f.groups,'bg');f.groups.push(g);s.background=g.id;state.layer=0;
    },'已建立背景组');
  }
  row(button('新建背景','createGroup',()=>create(false)),...(group?[button('独立副本','forkGroup',()=>create(true))]:[]));
  row(button('使用星月谷 · 三层视差','landscape',()=>create(false,landscape())));
  if(!group){text('选择已有组或新建一组，可叠放多张透明图片并独立调整视差。');return;}
  const update=fn=>edit(f=>fn(f.groups.find(g=>g.id===group.id)),'已更新背景组');
  const n=film.shots.filter(s=>s.background===group.id).length;
  text('共用此组的 '+n+' 幕将同步更新。需要独立调整时先建立副本。');
  row(field('组名','groupName',group.name),field('底色','color',group.color,'color'));
  row(button('更新底色与名称','applyGroup',()=>{
    const {groupName,color}=read('groupName','color');
    update(g=>Object.assign(g,{name:groupName,color}));
  }));
  row(button('＋ 添加图片层','addImage',async()=>{
    const file=await choose('image/jpeg,image/png,image/webp');if(!file)return;
    const url=await dataURL(file),image=new Image();image.src=url;await image.decode();
    update(g=>{
      g.layers.push({name:file.name,url,opacity:1,depth:0,x:0,y:0,scale:1});state.layer=g.layers.length-1;
    });
  }));
  if(!group.layers.length)return;
  const i=state.layer=Math.min(state.layer,group.layers.length-1),p=group.layers[i];
  options('bgLayer','图片图层 · 下方覆盖上方',group.layers.map((v,j)=>[j,v.name]),i,v=>{state.layer=+v;ctx.refresh();});
  row(field('平移 X','x',p.x),field('平移 Y','y',p.y));
  row(field('缩放','scale',p.scale),field('透明度','opacity',p.opacity));
  row(field('镜头视差 · 0 固定，1 完全跟随','depth',p.depth));
  row(button('应用图层','applyImage',()=>update(g=>Object.assign(g.layers[i],read('x','y','scale','opacity','depth')))),
    button('放到最前','frontImage',()=>update(g=>{g.layers.push(...g.layers.splice(i,1));state.layer=g.layers.length-1;})),
    button('删除','dropImage',()=>update(g=>g.layers.splice(i,1))));
}

function addCue(ctx,sound,addAsset){
  const {state,at,film,edit}=ctx;
  const global=state.bus==='music',start=global?state.frame:at.local;
  const limit=global?totalFrames(film):at.shot.frames;
  const cue=newSoundCue(sound,start,limit,film.fps);
  edit((f,shot)=>{
    if(addAsset)f.sounds.push(sound);
    const rows=global?f.music:shot.audio;
    rows.push(cue);
    state.cue=rows.length-1;
  },'声音已加入当前帧');
}

export function showAudio(ctx,ui){
  const {film,state,at,edit}=ctx;
  const {button,options,field,row,text,read,timing,values}=ui;
  const global=state.bus==='music',cues=global?film.music:at.shot.audio;
  options('bus','时间基准',[['shot','本幕声音 · 随分场移动'],['music','全片音乐 · 固定在主时间线']],state.bus,value=>{
    state.bus=value;state.cue=0;ctx.refresh();
  });
  row(button('＋ 从当前帧加入 WAV','newSound',async()=>{
    const file=await choose('.wav');if(!file)return;
    const data=(await dataURL(file)).split(',')[1];
    addCue(ctx,{id:nextId(film.sounds,'snd'),name:file.name,data,mime:'audio/wav'},true);
  }));
  if(film.sounds.length){
    row(field('声音库','soundAsset',film.sounds[0].id,film.sounds.map(s=>[s.id,s.name])));
    row(button('复用所选声音','repeatSound',()=>addCue(ctx,film.sounds.find(s=>s.id===read('soundAsset').soundAsset),false)));
  }
  text('预览和导出共用 48 kHz 立体声混音。橙色波形表示可能削波。Shift 单击时间线可跳到附近音峰。');
  if(!cues.length)return;
  const i=state.cue=Math.min(state.cue,cues.length-1),cue=cues[i];
  options('cue','声音片段',cues.map((c,j)=>[j,(j+1)+' · '+film.sounds.find(s=>s.id===c.sound).name]),i,v=>{state.cue=+v;ctx.refresh();});
  timing(cue);
  row(field('声像 · -1 左至 1 右','pan',cue.pan));
  row(field('淡入帧数','fadeIn',cue.fadeIn),field('淡出帧数','fadeOut',cue.fadeOut));
  function update(fn){edit((f,s)=>fn(global?f.music:s.audio),'已更新混音');}
  row(button('应用声音','applySound',()=>update(rows=>Object.assign(rows[i],values(),read('pan','fadeIn','fadeOut'))),'accent'),
    button('删除','dropSound',()=>update(rows=>rows.splice(i,1))));
}
