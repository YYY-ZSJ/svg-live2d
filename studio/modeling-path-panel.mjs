const field=(parent,title,control)=>{const l=document.createElement('label');l.append(title,control);parent.append(l);return control;};
const element=tag=>document.createElement(tag);

export function mountPathPanel(host,{model,index,selected,dispatch,notify,onSaved}){
  const panel=element('details'),title=element('summary');title.textContent='沿 SVG 路径放置骨骼';panel.append(title);host.append(panel);
  const input=(s,type='text')=>{const el=element('input');el.type=type;if(type==='number')el.step='any';return field(panel,s,el);};
  const select=(s,opts)=>{const el=element('select');for(const [v,t] of opts)el.add(new Option(t,v));return field(panel,s,el);};
  const id=input('路径约束 ID'),path=select('导向 SVG 路径',[]),ordered=input('沿路径的骨骼顺序（JSON 数组）');
  const bone=select('待加入的骨骼',[]),add=element('button');add.textContent='追加骨骼';panel.append(add);
  const positionMode=select('路径位置单位',[['fixed','SVG 单位'],['percent','总弧长百分数']]),position=input('路径起始位置','number');
  const spacingMode=select('骨骼间距模式',[['fixed','固定距离'],['percent','总弧长百分数'],['length','前骨长度加间距'],['proportional','按骨长分配总跨度百分数']]);
  const spacing=input('骨骼间距','number'),rotate=select('跟随方向',[['tangent','切线'],['chain','指向下一骨'],['none','保留旋转']]);
  const moveMix=input('位置混合','number'),turnMix=input('旋转混合','number'),offset=input('路径角度偏移','number');
  const apply=element('button'),report=element('output');apply.textContent='保存路径约束';report.setAttribute('aria-label','路径约束诊断');panel.append(apply,report);
  let previous,current;
  function refresh(kind,item,force=false){
    panel.hidden=kind!=='constraint';current=item?.type==='path'?item:null;
    if(panel.hidden||!panel.open)return;
    const m=model(),signature=JSON.stringify([m.revision,current?.id]);if(signature===previous&&!force)return;previous=signature;
    const paths=[...index()].filter(([,n])=>n[0]==='path').map(([id])=>id),bones=m.rig.bones??[],v=current??{};
    path.replaceChildren(...paths.map(k=>new Option(k,k)));bone.replaceChildren(...bones.map(b=>new Option(b.id,b.id)));
    let next=1;while((m.rig.constraints??[]).some(c=>c.id==='path-'+next))next++;
    id.value=v.id??('path-'+next);path.value=v.path??(paths.includes(selected())?selected():paths[0]??'');
    ordered.value=JSON.stringify(v.bones??[]);positionMode.value=v.positionMode??'fixed';position.value=v.position??0;
    spacingMode.value=v.spacingMode??'fixed';spacing.value=v.spacing??0;rotate.value=v.rotate??'tangent';
    moveMix.value=v.translateMix??1;turnMix.value=v.rotateMix??1;offset.value=v.angleOffset??0;
    apply.disabled=!paths.length||!bones.length;
  }
  const safe=fn=>async()=>{try{await fn();}catch(error){notify(error.message);}};
  add.onclick=safe(()=>{const list=JSON.parse(ordered.value);if(!list.includes(bone.value))list.push(bone.value);ordered.value=JSON.stringify(list);});
  apply.onclick=safe(async()=>{
    const value={...current,type:'path',id:id.value,path:path.value,bones:JSON.parse(ordered.value),positionMode:positionMode.value,
      position:position.valueAsNumber,spacingMode:spacingMode.value,spacing:spacing.valueAsNumber,rotate:rotate.value,
      translateMix:moveMix.valueAsNumber,rotateMix:turnMix.valueAsNumber,angleOffset:offset.valueAsNumber};
    await dispatch({op:'constraint.set',value});onSaved(value.id);
  });
  title.onclick=event=>{event.preventDefault();panel.open=!panel.open;if(panel.open)refresh('constraint',current,true);};
  panel.ontoggle=()=>{if(panel.open)refresh('constraint',current);};
  function observe(r){
    if(panel.hidden||!panel.open)return;
    const p=r?.modeling?.paths?.[current?.id],text=p?`${p.closed?'闭合':'开放'} · 弧长 ${+p.length.toFixed(3)} · ${p.targets.length} 根骨骼`:'';
    if(text!==report.textContent)report.textContent=text;
  }
  return {refresh,observe};
}
