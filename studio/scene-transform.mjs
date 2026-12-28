import {sceneCurve} from './scene-curve.mjs';
import {bindLayerRate} from './motion-layer-input.mjs';
import {placeKey} from './scene-key-drag.mjs';
import {element,fields} from './scene-input.mjs';
import {overlayTiming,transformAt} from './scene-model.mjs';
import {writeKey,removeKey} from './scene-edit.mjs';

function transformFields(ctx,ui,keys,offset){
  const {state,at,seek,run,edit}=ctx,{field,row,read,button,title,text}=ui;
  const camera=state.tab==='camera',t=state.frame-offset;
  title(camera?'镜头关键帧':'角色关键帧');
  const bar=element('div');bar.id='keys';
  for(const [k] of keys){
    const b=element('button','◆ '+k);
    if(k===t)b.className='active';
    b.onclick=run(()=>seek(offset+k,at.index));bar.append(b);
  }
  ctx.host.append(bar);
  if(t<0||(!camera&&t>=at.shot.actors[state.actor].end-at.shot.actors[state.actor].start)){
    text('当前帧位于角色片段外。单击上面的键可跳转。');return;
  }
  const v=transformAt(keys,t),key=keys.find(k=>k[0]===t);
  row(field('中心 X','x',v.x),field('中心 Y','y',v.y));
  row(field('缩放倍数','scale',v.scale),field('旋转 °','angle',v.angle));
  const curve=sceneCurve(ctx.host,ui,v.opacity,key?.[2]??'smooth');
  function change(fn){
    edit((film,shot)=>fn(camera?shot.camera:shot.actors[state.actor].keys),'已更新第 '+t+' 帧');
  }
  row(button('◆ 写入第 '+t+' 帧','putKey',()=>{
    const input=read('x','y','angle','scale','opacity'),ease=curve();
    change(rows=>writeKey(rows,t,input,ease));
  },'accent'),button('删键','removeKey',()=>change(rows=>removeKey(rows,t))));
  if(key){
    const selected={index:at.index,actor:camera?null:state.actor,time:t};
    const place=copy=>placeKey(ctx,selected,read('destination').destination,copy);
    row(field('目标 · 全片帧号','destination',state.frame));
    row(button('移动此键','moveKey',()=>place(false)),button('复制此键','copyKey',()=>place(true)));
  }
  text(camera?'拖动画面平移镜头，滚轮控制推拉。松开后写入本幕当前帧。':'拖动画面移动所选角色，滚轮调整大小。键位从角色入点开始计数。');
}

function actionFields(ctx,ui,animation,actor){
  const clips=animation.clips??[],options=clips.map(c=>[c.id,c.label||c.id]);
  const choice=ui.field('独立动作','clip',actor.clip,[['','主时间轴'],...options]);
  ui.row(choice);
  const toggle=ui.field('叠加到主轴，保留其他动作','keepMaster',!!actor.overlay,'checkbox');
  const panel=element('div'),holder=element('div');
  holder.append(toggle,panel);ctx.host.append(holder);
  let selected,collect,follow;
  function update(){
    const {clip,keepMaster}=ui.read('clip','keepMaster');
    holder.hidden=!clip;panel.hidden=!clip||!keepMaster;
    if(panel.hidden||clip===selected)return;
    panel.replaceChildren();
    const c=clips.find(v=>v.id===clip);
    const values=overlayTiming(animation,actor,c);
    const {row,field,text,read}=fields(panel,ctx.run);
    const option=(key,label)=>field(label,'layer-'+key,values[key],key==='loop'?'checkbox':'number');
    text('主轴 '+animation.duration+' 秒，片段 '+c.duration+' 秒。同一片段在此角色上仅按以下时段播放。');
    row(option('start','叠加起点'),option('end','叠加终点'));
    const start=panel.querySelector('#layer-start');
    follow=actor.clip===clip&&actor.overlay?.start!==undefined?null:
      ()=>{start.value=ctx.host.querySelector('#offset')?.value??actor.offset;};
    follow?.();
    start.oninput=()=>{follow=null;};
    row(option('offset','片段偏移 · 秒'),option('rate','片段速度'));
    bindLayerRate(panel.querySelector('#layer-rate'),panel.querySelector('#layer-offset'),()=>c);
    row(option('weight','权重 · 0–1'),option('loop','片段循环'));
    row(option('fadeIn','淡入 · 秒'),option('fadeOut','淡出 · 秒'));
    const drive=actor.clip!==clip||actor.overlay?.drivePendulums!==false;
    row(field('让叠加动作带动摆链','layer-drivePendulums',drive,'checkbox'));
    selected=clip;
    collect=()=>{
      const overlay=Object.fromEntries(Object.keys(values).map(k=>[k,read('layer-'+k)['layer-'+k]]));
      if(!read('layer-drivePendulums')['layer-drivePendulums'])overlay.drivePendulums=false;
      return overlay;
    };
  }
  choice.querySelector('select').onchange=toggle.querySelector('input').onchange=update;
  update();
  return {read:()=>panel.hidden?undefined:collect(),moveStart:()=>follow?.()};
}

export function showTransform(ctx,ui){
  const {state,at,film,edit}=ctx,{shot,start}=at;
  if(state.tab==='camera')return transformFields(ctx,ui,shot.camera,start);
  const {field,row,read,options,timing,values,button,text}=ui;
  if(!shot.actors.length){text('从左侧选择共享模型，加入本幕后就能设置独立动作和位置。');return;}
  const i=state.actor,a=shot.actors[i],model=film.models.find(m=>m.id===a.model).model;
  options('chooseActor','本幕角色 · 后排在上',shot.actors.map((v,j)=>[j,(j+1)+' · '+v.name]),i,value=>{
    state.actor=+value;ctx.refresh();
  });
  row(field('实例名称','actorName',a.name),field('镜像','mirror',a.mirror,'checkbox'));
  const action=actionFields(ctx,ui,model.animation,a);
  timing(a);
  ctx.host.querySelector('#offset').oninput=action.moveStart;
  row(button('应用片段','applyActor',()=>{
    const {actorName,clip,mirror}=read('actorName','clip','mirror');
    const overlay=action.read();
    edit((f,s)=>{
      const actor=Object.assign(s.actors[i],values(),{name:actorName,clip,mirror});
      if(overlay)actor.overlay=overlay;else delete actor.overlay;
    },'已更新角色片段');
  }),button('移除','dropActor',()=>edit((f,s)=>s.actors.splice(i,1),'已从本幕移除')));
  const move=by=>edit((f,s)=>{
    if(!s.actors[i+by])throw Error('已到图层边界');
    s.actors.splice(i+by,0,...s.actors.splice(i,1));state.actor=i+by;
  },'已更新角色前后顺序');
  row(button('向后','actorBack',()=>move(-1)),button('向前','actorFront',()=>move(1)));
  transformFields(ctx,ui,a.keys,start+a.start);
}
