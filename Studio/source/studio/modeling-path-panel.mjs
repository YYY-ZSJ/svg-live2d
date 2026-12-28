import {mountGuidePanel} from './guide-panel.mjs';
import {guideCommand} from './guide-edit.mjs';

const field=(parent,title,control)=>{const l=document.createElement('label');l.append(title,control);parent.append(l);return control;};
const element=tag=>document.createElement(tag);

export function mountPathPanel(host,env){
  const {model,index,selected,dispatch,notify,onSaved}=env;
  const panel=element('details'),title=element('summary');
  panel.dataset.modelTool='constraint:path';panel.dataset.keywords='路径约束 等距 闭环';
  title.textContent='沿 SVG 路径放置骨骼';panel.append(title);host.append(panel);
  const input=(s,type='text')=>{const el=element('input');el.type=type;if(type==='number')el.step='any';return field(panel,s,el);};
  const select=(s,opts)=>{const el=element('select');for(const [v,t] of opts)el.add(new Option(t,v));return field(panel,s,el);};
  const id=input('路径约束 ID'),path=select('导向 SVG 路径',[]),ordered=input('沿路径的骨骼顺序（JSON 数组）');
  const bone=select('待加入的骨骼',[]),add=element('button');add.textContent='追加骨骼';panel.append(add);
  const positionMode=select('路径位置单位',[['fixed','SVG 单位'],['percent','总弧长百分数']]),position=input('路径起始位置','number');
  const spacingMode=select('骨骼间距模式',[['fixed','固定距离'],['percent','总弧长百分数'],['length','前骨长度加间距'],['proportional','按骨长分配总跨度百分数']]);
  const spacing=input('骨骼间距','number'),rotate=select('跟随方向',[['tangent','切线'],['chain','指向下一骨'],['chainScale','朝向并伸至下一骨'],['none','保留旋转']]);
  const moveMix=input('位置混合','number'),turnMix=input('旋转混合','number'),offset=input('路径角度偏移','number');
  const moveY=input('纵向跟随量（留空同位置权重）','number');
  const space=select('路径排布方式',[['inherit','逐骨继承'],['world','整组世界空间'],['display','翻面后排布（可收缩到零）']]);
  const connect=input('前骨尖端接续（指向下一骨，零角偏移）','checkbox');
  const scaleStep=input('间距随骨轴伸缩','checkbox');
  const angleBone=select('角偏移的镜像参考骨',[]);
  function availability(){
    const grouped=space.value!=='inherit';
    connect.parentElement.hidden=!grouped||rotate.value!=='chain';
    scaleStep.parentElement.hidden=!grouped||!['length','fixed'].includes(spacingMode.value);
  }
  space.onchange=rotate.onchange=spacingMode.onchange=availability;
  const last=input('末骨也对准下一个采样点','checkbox');
  const guide=mountGuidePanel(panel,env,path,ordered);
  const apply=element('button'),report=element('output');apply.textContent='保存路径约束';report.setAttribute('aria-label','路径约束诊断');panel.append(apply,report);
  let previous,current;
  function refresh(kind,item,force=false){
    panel.hidden=kind!=='constraint';current=item?.type==='path'?item:null;
    if(panel.hidden||!panel.open){guide.draw(null);return;}
    const m=model(),signature=JSON.stringify([m.revision,current?.id]);if(signature===previous&&!force)return;previous=signature;
    const paths=[...index()].filter(([,n])=>n[0]==='path').map(([id])=>id),bones=m.rig.bones??[],v=current??{};
    path.replaceChildren(...paths.map(k=>new Option(k,k)));bone.replaceChildren(...bones.map(b=>new Option(b.id,b.id)));
    let next=1;while((m.rig.constraints??[]).some(c=>c.id==='path-'+next))next++;
    id.value=v.id??('path-'+next);path.value=v.path??(paths.includes(selected())?selected():paths[0]??'');
    ordered.value=JSON.stringify(v.bones??[]);positionMode.value=v.positionMode??'fixed';position.value=v.position??0;
    spacingMode.value=v.spacingMode??'fixed';spacing.value=v.spacing??0;rotate.value=v.rotate??'tangent';
    moveMix.value=v.translateMix??1;turnMix.value=v.rotateMix??1;offset.value=v.angleOffset??0;
    moveY.value=v.translateMixY??'';space.value=v.space??'inherit';
    angleBone.replaceChildren(new Option('固定方向',''),...bones.map(b=>new Option(b.id,b.id)));
    angleBone.value=v.angleBone??'';connect.checked=!!v.connect;scaleStep.checked=!!v.scaleSpacing;
    availability();last.checked=!!v.fitLast;guide.load(current);
    apply.disabled=!bones.length;
  }
  const safe=fn=>async()=>{try{await fn();}catch(error){notify(error.message);}};
  add.onclick=safe(()=>{const list=JSON.parse(ordered.value);if(!list.includes(bone.value))list.push(bone.value);ordered.value=JSON.stringify(list);});
  apply.onclick=safe(async()=>{
    const value={...current,type:'path',id:id.value,path:path.value,bones:JSON.parse(ordered.value),positionMode:positionMode.value,
      position:position.valueAsNumber,spacingMode:spacingMode.value,spacing:spacing.valueAsNumber,rotate:rotate.value,
      translateMix:moveMix.valueAsNumber,rotateMix:turnMix.valueAsNumber,angleOffset:offset.valueAsNumber};
    if(moveY.value!=='')value.translateMixY=moveY.valueAsNumber;else delete value.translateMixY;
    if(space.value!=='inherit')value.space=space.value;else delete value.space;
    if(!connect.parentElement.hidden&&connect.checked)value.connect=true;else delete value.connect;
    if(!scaleStep.parentElement.hidden&&scaleStep.checked)value.scaleSpacing=true;else delete value.scaleSpacing;
    if(angleBone.value)value.angleBone=angleBone.value;else delete value.angleBone;
    if(last.checked)value.fitLast=true;else delete value.fitLast;
    if(guide.read()){value.guide=guide.read();delete value.path;}
    else delete value.guide;
    await dispatch(guideCommand(model(),value));onSaved(value.id);
  });
  title.onclick=event=>{event.preventDefault();panel.open=!panel.open;if(panel.open)refresh('constraint',current,true);};
  panel.ontoggle=()=>{if(panel.open)refresh('constraint',current);};
  function observe(r){
    guide.draw(r);
    if(panel.hidden||!panel.open)return;
    const p=r?.modeling?.paths?.[current?.id],text=p?`${p.closed?'闭合':'开放'} · 弧长 ${+p.length.toFixed(3)} · ${p.targets.length} 根骨骼`:'';
    if(text!==report.textContent)report.textContent=text;
  }
  return {refresh,observe};
}
