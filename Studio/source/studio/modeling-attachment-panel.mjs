import {attachmentOverlay} from './attachment-overlay.mjs';

const tag=(kind,text)=>{const e=document.createElement(kind);if(text)e.textContent=text;return e;};
const opt=s=>new Option(s,s);
function field(host,title,e){const row=tag('label',title);e.setAttribute('aria-label',title);row.append(e);host.append(row);return e;}
function options(el,ids,value,empty){el.replaceChildren(...(empty?[new Option(empty,'')]:[]),...ids.map(opt));if([...el.options].some(o=>o.value===value))el.value=value;}

export function mountAttachmentPanel(host,{model,index,selected,dispatch,notify,observe,svg,onSave,onDetach}){
  const panel=tag('fieldset'),legend=tag('legend','附件与共享表面');
  panel.dataset.modelTool='attachment';panel.dataset.keywords='边界框 碰撞框 挂点 裁剪';
  panel.append(legend);host.append(panel);
  const id=field(panel,'附件或材质 ID',tag('input')),type=field(panel,'附件类型',tag('select'));
  for(const [k,v] of [['point','随骨点'],['bounds','随骨多边形'],['clip','跨槽裁剪或蒙版']])type.add(new Option(v,k));
  const target=field(panel,'附件或材质 SVG 对象',tag('input')),pick=tag('button','采用所选 SVG 对象');panel.append(pick);
  const sourceKind=field(panel,'材质形变来源',tag('select'));
  sourceKind.add(new Option('蒙皮网格','skin'));sourceKind.add(new Option('发束曲线','curve'));
  const master=field(panel,'共享主网格',tag('select')),resource=field(panel,'裁剪或蒙版资源',tag('select'));
  const boundary=field(panel,'复用碰撞边界',tag('select')),space=field(panel,'裁剪坐标系',tag('select'));
  for(const [v,label] of [['target','对象局部'],['root','SVG 根坐标'],['bone','随骨局部']])space.add(new Option(label,v));
  const boundSpace=field(panel,'多骨边界坐标系',tag('select'));
  boundSpace.add(new Option('各骨局部','bone'));boundSpace.add(new Option('静止 SVG 坐标','bind'));
  const start=field(panel,'起始槽',tag('select')),end=field(panel,'结束槽',tag('select')),inverse=field(panel,'反向裁剪',tag('input'));
  inverse.type='checkbox';
  const order=field(panel,'随绘序重新确定裁剪范围',tag('select')),through=field(panel,'裁剪到最前槽',tag('input'));
  through.type='checkbox';through.onchange=()=>{end.disabled=through.checked;};
  const weights=field(panel,'多骨权重 JSON（可选）',tag('input'));
  const own=field(panel,'单独编辑网格修形键',tag('input'));own.type='checkbox';
  const pin=field(panel,'保持主件位置和尺寸',tag('input'));pin.type='checkbox';
  const mapping=field(panel,'材质到主件的六个矩阵值（可选）',tag('input'));
  const render=field(panel,'链接材质绘制方式',tag('select'));
  render.add(new Option('采样原 SVG','sample'));render.add(new Option('分段矢量笔触（实色路径）','path'));
  const bone=field(panel,'附件运动骨',tag('select')),points=field(panel,'附件局部坐标',tag('input')),angle=field(panel,'点附件方向',tag('input'));
  angle.type='number';angle.step='any';
  const slot=field(panel,'启用附件的插槽',tag('select')),choice=field(panel,'启用附件的选项',tag('select'));
  const save=tag('button','保存附件或链接材质'),live=tag('output');live.setAttribute('aria-label','附件实时坐标');panel.append(save,live);
  const detach=tag('button','解除链接并复制蒙皮');panel.append(detach);
  detach.onclick=async()=>{
    try{
      const {target,id}=editing;
      await dispatch({op:'meshLink.detach',id});
      onDetach(model().rig.skins.find(s=>s.target===target).id);
    }catch(e){notify(e.message);}
  };
  const overlay=attachmentOverlay(host,panel,{svg,observe});
  let editing=null,category=null;
  const hide=(e,value)=>{e.parentElement.hidden=value;};
  function toggle(){
    const linked=category==='meshLink',clip=!linked&&type.value==='clip';
    detach.hidden=!linked||!editing||editing.sourceKind==='curve';
    hide(own,!linked||sourceKind.value!=='skin');hide(pin,!linked);hide(mapping,!linked);
    hide(type,linked);hide(sourceKind,!linked);hide(master,!linked);hide(render,!linked);hide(target,!linked&&!clip);pick.hidden=!linked&&!clip;hide(resource,!clip||!!boundary.value);
    hide(boundary,!clip);hide(space,!clip||!!boundary.value);hide(boundSpace,linked||type.value!=='bounds');
    hide(start,!clip);hide(end,!clip);hide(inverse,!clip);hide(order,!clip);hide(through,!clip);hide(weights,linked||type.value!=='bounds');
    hide(bone,linked||clip&&(!!boundary.value||space.value!=='bone'));hide(points,linked||clip);hide(angle,linked||type.value!=='point');
    hide(slot,linked);hide(choice,linked||!slot.value);
  }
  function masters(value){
    const rig=model().rig,sources=sourceKind.value==='curve'?rig.curves??[]:(rig.skins??[]).filter(s=>s.mesh);
    options(master,sources.map(s=>s.id),value);
  }
  boundary.onchange=space.onchange=toggle;
  sourceKind.onchange=()=>{masters();toggle();};
  function setChoice(v){const s=(model().rig.slots??[]).find(x=>x.id===slot.value);options(choice,Object.keys(s?.choices??{}),v);toggle();}
  slot.onchange=()=>setChoice();type.onchange=()=>{points.value=type.value==='point'?'[0,0]':'[[0,0],[12,0],[0,8]]';toggle();};
  pick.onclick=()=>{target.value=selected()??'';};
  save.onclick=async()=>{
    try{
      let value;
      if(category==='meshLink'){
        value={...editing,id:id.value,target:target.value,source:master.value};
        if(own.checked&&sourceKind.value==='skin')value.ownDeform=true;else delete value.ownDeform;
        if(pin.checked)value.pinToSource=true;else delete value.pinToSource;
        if(mapping.value.trim())value.materialToSource=mapping.value.trim().split(/[\s,]+/).map(Number);
        else delete value.materialToSource;
        if(render.value==='path')value.render='path';else delete value.render;
        if(sourceKind.value==='curve')value.sourceKind='curve';else delete value.sourceKind;
      }else{
        value={id:id.value,kind:type.value};
        if(slot.value)value.when={slot:slot.value,choice:choice.value};
        if(type.value==='clip'){
          if(start.value||end.value||through.checked||order.value){
            value.startSlot=start.value;
            if(through.checked)value.throughEnd=true;else value.endSlot=end.value;
            if(order.value)value.order=order.value;
          }else value.target=target.value;
          if(inverse.checked)value.inverse=true;
          if(boundary.value)value.bounds=boundary.value;
          else{
            value.resource=resource.value;
            if(space.value!=='target')value.space=space.value;
            if(space.value==='bone')value.bone=bone.value;
          }
        }
        else{if(bone.value)value.bone=bone.value;if(type.value==='bounds'){value.points=JSON.parse(points.value);if(weights.value){value.weights=JSON.parse(weights.value);if(boundSpace.value==='bind')value.space='bind';if(editing?.bindOffsets)value.bindOffsets=editing.bindOffsets;}}
          else {value.point=JSON.parse(points.value);value.angle=angle.valueAsNumber;}}
      }
      await dispatch({op:category+'.set',value});onSave(value.id);
    }catch(e){notify(e.message);}
  };
  function report(r){
    overlay(r);if(panel.hidden||!editing)return;
    const a=r?.modeling?.attachments?.[editing.id];
    const rendering=r?.modeling?.meshes?.[editing.target]?.rendering;
    const method={'bezier-paths':'分段矢量笔触','source-affine':'原稿仿射','svg-sampling':'原生材质采样'};
    const text=category==='meshLink'&&rendering?(method[rendering.method]+(rendering.reason?' · '+rendering.reason:'')):category==='attachment'&&a?(a.active?'启用　':'停用　')+JSON.stringify(a.point??a.points??a.resource):'';
    if(live.textContent!==text)live.textContent=text;
  }
  return {refresh(kind,item){
    panel.hidden=!['attachment','meshLink'].includes(kind);overlay(observe());if(panel.hidden)return;
    if(kind===category&&editing===item)return;category=kind;editing=item;
    own.checked=!!item?.ownDeform;pin.checked=!!item?.pinToSource;mapping.value=item?.materialToSource?.join(', ')??'';
    id.value=item?.id??'';target.value=item?.target??selected()??'';
    type.value=item?.kind??'point';sourceKind.value=item?.sourceKind??'skin';render.value=item?.render??'sample';masters(item?.source);
    for(const [el,v] of [[start,item?.startSlot],[end,item?.endSlot]])options(el,(model().rig.slots??[]).map(s=>s.id),v??'','单对象');
    options(order,(model().rig.orders??[]).map(r=>r.id),item?.order??'','固定槽序');
    through.checked=end.disabled=!!item?.throughEnd;
    inverse.checked=!!item?.inverse;weights.value=item?.weights?JSON.stringify(item.weights):'';
    options(boundary,(model().rig.attachments??[]).filter(a=>a.kind==='bounds').map(a=>a.id),item?.bounds??'','使用 SVG 资源');
    space.value=item?.kind==='clip'?item.space??'target':'target';boundSpace.value=item?.space==='bind'?'bind':'bone';
    options(resource,[...index()].filter(([,node])=>['mask','clipPath'].includes(node[0])).map(([key])=>key),item?.resource);
    options(bone,(model().rig.bones??[]).map(b=>b.id),item?.bone??'','SVG 根坐标');points.value=JSON.stringify(item?.point??item?.points??[0,0]);angle.value=item?.angle??0;
    options(slot,(model().rig.slots??[]).map(s=>s.id),item?.when?.slot??'','始终启用');setChoice(item?.when?.choice);live.textContent='';report(observe());
  },observe:report};
}
