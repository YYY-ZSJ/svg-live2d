const tag=(kind,text)=>{const e=document.createElement(kind);if(text)e.textContent=text;return e;};
const opt=s=>new Option(s,s);
function field(host,title,e){const row=tag('label',title);e.setAttribute('aria-label',title);row.append(e);host.append(row);return e;}
function options(el,ids,value,empty){el.replaceChildren(...(empty?[new Option(empty,'')]:[]),...ids.map(opt));if([...el.options].some(o=>o.value===value))el.value=value;}

export function mountAttachmentPanel(host,{model,index,selected,dispatch,notify,observe,onSave}){
  const panel=tag('fieldset'),legend=tag('legend','附件与共享表面');panel.append(legend);host.append(panel);
  const id=field(panel,'附件或材质 ID',tag('input')),type=field(panel,'附件类型',tag('select'));
  for(const [k,v] of [['point','随骨点'],['bounds','随骨多边形'],['clip','SVG 裁剪或蒙版']])type.add(new Option(v,k));
  const target=field(panel,'附件或材质 SVG 对象',tag('input')),pick=tag('button','采用所选 SVG 对象');panel.append(pick);
  const sourceKind=field(panel,'材质形变来源',tag('select'));
  sourceKind.add(new Option('蒙皮网格','skin'));sourceKind.add(new Option('发束曲线','curve'));
  const master=field(panel,'共享主网格',tag('select')),resource=field(panel,'裁剪或蒙版资源',tag('select'));
  const render=field(panel,'链接材质绘制方式',tag('select'));
  render.add(new Option('采样原 SVG','sample'));render.add(new Option('分段矢量笔触（实色路径）','path'));
  const bone=field(panel,'附件运动骨',tag('select')),points=field(panel,'附件局部坐标',tag('input')),angle=field(panel,'点附件方向',tag('input'));
  angle.type='number';angle.step='any';
  const slot=field(panel,'启用附件的插槽',tag('select')),choice=field(panel,'启用附件的选项',tag('select'));
  const save=tag('button','保存附件或链接材质'),live=tag('output');live.setAttribute('aria-label','附件实时坐标');panel.append(save,live);
  let editing=null,category=null;
  const hide=(e,value)=>{e.parentElement.hidden=value;};
  function toggle(){
    const linked=category==='meshLink',clip=!linked&&type.value==='clip';
    hide(type,linked);hide(sourceKind,!linked);hide(master,!linked);hide(render,!linked);hide(target,!linked&&!clip);pick.hidden=!linked&&!clip;hide(resource,!clip);
    hide(bone,linked||clip);hide(points,linked||clip);hide(angle,linked||type.value!=='point');
    hide(slot,linked);hide(choice,linked||!slot.value);
  }
  function masters(value){
    const rig=model().rig,sources=sourceKind.value==='curve'?rig.curves??[]:(rig.skins??[]).filter(s=>s.mesh);
    options(master,sources.map(s=>s.id),value);
  }
  sourceKind.onchange=()=>masters();
  function setChoice(v){const s=(model().rig.slots??[]).find(x=>x.id===slot.value);options(choice,Object.keys(s?.choices??{}),v);toggle();}
  slot.onchange=()=>setChoice();type.onchange=()=>{points.value=type.value==='point'?'[0,0]':'[[0,0],[12,0],[0,8]]';toggle();};
  pick.onclick=()=>{target.value=selected()??'';};
  save.onclick=async()=>{
    try{
      let value;
      if(category==='meshLink'){
        value={...editing,id:id.value,target:target.value,source:master.value};
        if(render.value==='path')value.render='path';else delete value.render;
        if(sourceKind.value==='curve')value.sourceKind='curve';else delete value.sourceKind;
      }else{
        value={id:id.value,kind:type.value};
        if(slot.value)value.when={slot:slot.value,choice:choice.value};
        if(type.value==='clip'){value.target=target.value;value.resource=resource.value;}
        else{if(bone.value)value.bone=bone.value;if(type.value==='bounds')value.points=JSON.parse(points.value);
          else {value.point=JSON.parse(points.value);value.angle=angle.valueAsNumber;}}
      }
      await dispatch({op:category+'.set',value});onSave(value.id);
    }catch(e){notify(e.message);}
  };
  function report(r){
    if(panel.hidden||!editing)return;
    const a=r?.modeling?.attachments?.[editing.id];
    const rendering=r?.modeling?.meshes?.[editing.target]?.rendering;
    const method={'bezier-paths':'分段矢量笔触','source-affine':'原稿仿射','svg-sampling':'原生材质采样'};
    const text=category==='meshLink'&&rendering?(method[rendering.method]+(rendering.reason?' · '+rendering.reason:'')):category==='attachment'&&a?(a.active?'启用　':'停用　')+JSON.stringify(a.point??a.points??a.resource):'';
    if(live.textContent!==text)live.textContent=text;
  }
  return {refresh(kind,item){
    panel.hidden=!['attachment','meshLink'].includes(kind);if(panel.hidden)return;
    if(kind===category&&editing===item)return;category=kind;editing=item;
    id.value=item?.id??'';target.value=item?.target??selected()??'';
    type.value=item?.kind??'point';sourceKind.value=item?.sourceKind??'skin';render.value=item?.render??'sample';masters(item?.source);
    options(resource,[...index()].filter(([,node])=>['mask','clipPath'].includes(node[0])).map(([key])=>key),item?.resource);
    options(bone,(model().rig.bones??[]).map(b=>b.id),item?.bone??'','SVG 根坐标');points.value=JSON.stringify(item?.point??item?.points??[0,0]);angle.value=item?.angle??0;
    options(slot,(model().rig.slots??[]).map(s=>s.id),item?.when?.slot??'','始终启用');setChoice(item?.when?.choice);live.textContent='';report(observe());
  },observe:report};
}
