import {modelingCollections} from './modeling-check.mjs';
import {at} from './geometry.mjs';
import {measureModelingSource} from './source-measure.mjs';
export {measureModelingSource};
import {mountModelingCanvas} from './modeling-canvas.mjs';
import {mountInfluencePanel} from './modeling-influence-panel.mjs';
import {mountGridCreator} from './modeling-form-grid.mjs';
import {mountPathPanel} from './modeling-path-panel.mjs';
import {mountBoneAxes} from './modeling-bone-panel.mjs';
import {alphaCage} from './alpha-cage.mjs';
import {mountAutoWeightOptions} from './modeling-weight-brush.mjs';
import {mountOutfitPanel} from './modeling-outfit-panel.mjs';
import {mountPartPanel} from './part-panel.mjs';
import {mountPartSwitch} from './part-switch-panel.mjs';
import {mountSlotEditor} from './modeling-slot-panel.mjs';
import {mountAttachmentPanel} from './modeling-attachment-panel.mjs';
import {mountCurveSourcePanel} from './modeling-curve-panel.mjs';
import {mountTopologyPanel} from './modeling-topology-panel.mjs';
import {mountBonePhysics} from './bone-physics-panel.mjs';
import {mountDeformerPanel} from './modeling-deformer-panel.mjs';
import {mountSeamPanel} from './modeling-seam-panel.mjs';
import {mountChainCreator} from './modeling-chain-panel.mjs';
import {mountFollowPanel} from './modeling-follow-panel.mjs';
import {mountMappingPanel} from './modeling-mapping-panel.mjs';
import {mountSliderPanel} from './modeling-slider-panel.mjs';
import {mountIkEditor} from './modeling-ik-panel.mjs';

const labels={skeleton:'骨骼',composite:'部件合成与混合',partSwitch:'部件切换与联动',slider:'动画滑块',blend:'表情限重与压制',pendulum:'多段摆链与参数输出',form:'参数关键形状',deformer:'父子变形器',seam:'两片共享边',skin:'表面蒙皮',meshLink:'共享网格材质',curve:'曲线发束与分叉',constraint:'骨骼约束',slot:'附件插槽',outfit:'套装与组合换装',attachment:'点、边界与裁剪附件',order:'局部绘序'};
const h=(tag,text)=>{const e=document.createElement(tag);if(text!=null)e.textContent=text;return e;};
const option=(value,text)=>{const e=h('option',text);e.value=value;return e;};

function initialCommand(name,model,index,target,measurement) {
  const rig=model.rig,bones=rig.bones??[],first=bones[0]?.id??'root',param=Object.keys(rig.parameters)[0]??'turn';
  const p=rig.parameters[param]??{min:-1,max:1},center=measurement?.center??[0,0];
  const keys=[p.min,p.max],nextId=base=>{const used=new Set((rig[modelingCollections[name]]??[]).map(v=>v.id));let i=1;while(used.has(base+'-'+i))i++;return base+'-'+i;};
  const id=nextId(name);let value;
  if (name==='skeleton') {
    const [x,y]=measurement?at(measurement.localToRoot,center):center;
    value={id,parent:null,x,y,length:measurement?Math.max(1,measurement.bounds[2]/2):40,angle:0};
  }
  if(name==='partSwitch')value={id,fade:.2,members:[{parameter:id+'_A'},{parameter:id+'_B'}]};
  if(name==='composite')value={id,target,mode:'multiply',alpha:1};
  if(name==='slider')value={id,parameter:param,range:[p.min,p.max],clip:model.animation.clips?.[0]?.id??''};
  if(name==='blend')value={id,limit:1,members:[{form:rig.forms?.[0]?.id??'',parameter:param,priority:1,suppress:[]}]};
  if(name==='pendulum')value={id,input:param,wind:0,gravity:0,segments:[1,2,3].map(i=>({output:'hair'+i,frequency:4-i*.5,damping:.72}))};
  if (name==='form') value={id,target,axes:[{parameter:param,keys}],pivot:center,keys:[{at:[p.min],value:{angle:0}},{at:[p.max],value:{angle:15}}]};
  if (name==='deformer') value={id,kind:'rotation',targets:[],frame:measurement?.localToRoot??[1,0,0,1,0,0],pivot:center,axes:[{parameter:param,keys}],keys:[{at:[p.max],value:{angle:15}}]};
  if (name==='skin') value={id,target,weights:{[first]:1}};
  if (name==='curve') {
    const [x,y,w,h]=measurement?.bounds??[0,0,20,80],basis=measurement?.localToRoot??[1,0,0,1,0,0];
    const raw=index.get(target)?.[1]['data-spine'],points=raw?raw.trim().split(/\s+/).map(p=>p.split(',').map(Number)):[[x+w/2,y],[x+w/2,y+h/2],[x+w/2,y+h]];
    const width=Math.max(.5,Math.min(w,h)*.12)*Math.hypot(basis[0],basis[1]);
    value={id,target,space:'svg-rest',spine:points.map(p=>at(basis,p)),widths:[[0,width],[1,width]],controls:[
      {u:0,drivers:[]},{u:.5,drivers:[{parameter:param,gain:.35}]},{u:1,drivers:[{parameter:param,gain:1}]}],tolerance:.3,segments:12};
  }
  if (name==='constraint') value={id,type:'ik',bones:[first],target:measurement?at(measurement.localToRoot,center):[40,20],mix:1};
  if (name==='slot'||name==='order') {
    const owner=[...index].find(([,node])=>node.slice(2).some(n=>Array.isArray(n)&&n[1].id===target));
    const sibling=owner?.[1].slice(2).find(n=>Array.isArray(n)&&n[1].id&&n[1].id!==target)?.[1].id??'other';
    value=name==='slot'?{id,choices:{a:target,b:sibling},active:'a'}:{id,parent:owner?.[0]??'layer',targets:[sibling,target],parameter:param,range:[p.max,p.max]};
  }
  if(name==='outfit')value={id,choices:Object.fromEntries((rig.slots??[]).map(s=>[s.id,s.active]))};
  if(name==='meshLink'){
    const skin=(rig.skins??[]).find(s=>s.mesh);
    value=skin?{id,target,source:skin.id}:{id,target,sourceKind:'curve',source:rig.curves?.[0]?.id??''};
  }
  if(name==='seam'){const skins=(rig.skins??[]).filter(s=>s.mesh);value={id,source:skins[0]?.id,target:skins[1]?.id,sourceEdge:[],targetEdge:[],radius:0};}
  if(name==='attachment')value={id,kind:'point',bone:first,point:[0,0],angle:0};
  return {op:name+'.set',id,value};
}

export function mountModelingPanel({host,model,index,selected,select,dispatch,notify,preview,restore,observe=()=>null,inspectGeometry,svg,pause,precision,exportPose,frameRate,seek}) {
  const section=h('details'),summary=h('summary','参数形状、骨骼与附件');
  const toolbar=h('div'),kind=h('select'),items=h('select'),create=h('button','新建'),locate=h('button','定位对象');
  const body=h('textarea'),apply=h('button','应用配置'),drop=h('button','删除条目'),automatic=h('button','按骨距计算权重'),fit=h('button','重新贴合轮廓');
  kind.setAttribute('aria-label','建模类别');items.setAttribute('aria-label','建模条目');body.setAttribute('aria-label','建模命令');
  body.rows=8;body.spellcheck=false;body.style.width='100%';body.style.boxSizing='border-box';
  for (const [id,title] of Object.entries(labels)) kind.append(option(id,title));
  automatic.dataset.modelTool='skin';fit.dataset.modelTool='skin:mesh';
  toolbar.append(kind,items,create,locate);section.append(summary,toolbar,body,apply,drop,automatic,fit);host.append(section);
  const constraintTools=h('div'),up=h('button','提前执行约束'),down=h('button','推后执行约束'),ikStatus=h('output');
  ikStatus.setAttribute('aria-label','当前 IK 诊断');ikStatus.style.whiteSpace='pre-line';
  constraintTools.dataset.modelTool='constraint';
  constraintTools.append(up,down,ikStatus);section.append(constraintTools);
  const parentTools=h('div'),parentBone=h('select'),preserve=h('input'),keepLabel=h('label'),reparent=h('button','更换运动父骨');
  parentBone.setAttribute('aria-label','新运动父骨');preserve.type='checkbox';preserve.checked=true;
  parentTools.dataset.modelTool='skeleton';
  keepLabel.append(preserve,'保留静止世界坐标系');parentTools.append(parentBone,keepLabel,reparent);section.append(parentTools);
  let loaded=null;
  const getList=()=>model().rig[modelingCollections[kind.value]]??[];
  const current=()=>getList().find(v=>v.id===items.value);
  const showBoneAxes=mountBoneAxes(section,{current,dispatch,notify});
  const autoWeights=mountAutoWeightOptions(section);
  const selectItem=id=>{refresh();items.value=id;pick();};
  const chains=mountChainCreator(section,{model,dispatch,notify,onSaved:selectItem});
  const raw=h('button','查看建模命令');
  function showCommand(enabled){
    body.hidden=apply.hidden=!enabled;
    raw.textContent=enabled?'收起建模命令':'查看建模命令';
    raw.setAttribute('aria-expanded',String(enabled));
  }
  raw.onclick=()=>showCommand(body.hidden);
  body.before(raw);
  const controls={model,dispatch,notify,preview,observe,exportPose,seek,onSave:selectItem};
  function commandVisibility(mappingOpen=false){
    raw.hidden=kind.value!=='slider'&&!(kind.value==='constraint'&&(current()?.mappings||current()?.mixes||current()?.type==='ik'||mappingOpen));
    showCommand(raw.hidden);
  }
  const ik=mountIkEditor(section,{...controls,svg,pause,frameRate,onSaved:selectItem,before:raw});
  const slider=mountSliderPanel(raw,controls);
  const follow=mountFollowPanel(raw,{...controls,onExpand:commandVisibility});
  const mapping=mountMappingPanel(raw,{...controls,svg,pause,onExpand:commandVisibility});
  const physical=mountBonePhysics(section,{model,dispatch,notify,onSave:selectItem});
  const influence=mountInfluencePanel(section,{model,dispatch,notify});
  const gridCreator=mountGridCreator(section,{model,selected,dispatch,notify,measure:measureModelingSource,onSaved:id=>{selectItem(id);redraw.open();}});
  const paths=mountPathPanel(section,{model,index,selected,dispatch,notify,observe,seek,pause,svg,exportPose,onSaved:selectItem});
  const outfits=mountOutfitPanel(section,{model,dispatch,notify,observe,onSave:selectItem});
  const partSwitch=mountPartSwitch(section,{model,selected,dispatch,notify,preview,restore,onSave:selectItem,exportPose});
  const part=mountPartPanel(section,{model,selected,dispatch,notify,preview,restore,onSave:selectItem});
  const editSlot=mountSlotEditor(section,{index,model,exportPose,selected,dispatch,notify,onSave:selectItem});
  const attach=mountAttachmentPanel(section,{model,index,selected,dispatch,notify,observe,svg,onSave:selectItem,
    onDetach:id=>{kind.value='skin';selectItem(id);}});
  const curveSource=mountCurveSourcePanel(section,{index,selected,dispatch,notify,draft:()=>JSON.parse(body.value),onSave:selectItem});
  const topology=mountTopologyPanel(section,{model,index,preview,restore,dispatch,notify,inspectGeometry,observe,measure:measureModelingSource,frameRate});
  const deformer=mountDeformerPanel(section,{model,selected,dispatch,notify,measure:measureModelingSource,onSave:selectItem,pause,observe,precision});
  const shared=mountSeamPanel(section,controls);
  function showIk(report){
    redraw.observe();
    slider.observe(report);mapping.observe(report);follow.observe(report);
    physical.observe(report);
    ik.observe(report);
    paths.observe(report);
    outfits.observe(report);
    attach.observe(report);
    topology.observe(report);
    shared.observe(report);
    if(!section.open||constraintTools.hidden)return;
    const r=report?.modeling?.ik?.[items.value],point=p=>p.map(n=>+n.toFixed(3)).join(', ');
    const row=(label,s)=>`${label}　目标 (${point(s.target)})　末端 (${point(s.tip)})　误差 ${+s.error.toFixed(4)}`;
    const lines=r?[row('求解时',r.atSolve),row('最终',r.final)]:[];
    if(r?.changedBy.length)lines.push('后续改动　'+r.changedBy.map(c=>c.id).join(' → '));
    const message=lines.join('\n');if(ikStatus.textContent!==message)ikStatus.textContent=message;
  }
  const redraw=mountModelingCanvas({host:section,model,dispatch,notify,precision,frameRate},()=>({kind:kind.value,item:current()}));
  const show=cmd=>{body.value=JSON.stringify(cmd,null,2);loaded=body.value;};
  function template() {
    const m=model(),target=selected();
    // The document root is not a drawable child in the SVG measurement view.
    let measurement;
    if (section.open&&target&&target!==m.source.svg[1].id) {try {measurement=measureModelingSource(m,target);}catch(e){notify(e.message);}}
    show(initialCommand(kind.value,m,index(),target,measurement));
  }
  function pick() {
    const item=current();
    commandVisibility();
    chains(kind.value);ik.refresh(kind.value,item);
    influence(kind.value,item);gridCreator(kind.value);curveSource(kind.value,item);
    paths.refresh(kind.value,item);
    outfits.refresh(kind.value,item);
    editSlot(kind.value,item);part(kind.value,item);
    partSwitch(kind.value,item,kind.value==='partSwitch'&&!item?initialCommand('partSwitch',model(),index()).value:null);
    attach.refresh(kind.value,item);
    topology.refresh(kind.value,item);
    slider.refresh(kind.value,item,kind.value==='slider'&&!item?initialCommand('slider',model(),index()).value:null);
    mapping.refresh(kind.value,item);follow.refresh(kind.value,item);
    physical.refresh(kind.value,item);
    deformer(kind.value,item);
    shared.refresh(kind.value,item);
    if (item) show({op:kind.value+'.set',id:item.id,value:item});else template();
    drop.disabled=!item;locate.disabled=!item?.target;
    automatic.hidden=kind.value!=='skin';
    autoWeights.refresh(!automatic.hidden,model().rig.bones??[]);
    fit.hidden=kind.value!=='skin'||!item?.mesh;
    constraintTools.hidden=kind.value!=='constraint'||!item;
    if(!constraintTools.hidden){const row=getList().indexOf(item);up.disabled=row===0;down.disabled=row===getList().length-1;showIk(observe());}
    parentTools.hidden=kind.value!=='skeleton'||!item;
    showBoneAxes(parentTools.hidden?null:item);
    if(!parentTools.hidden){
      const bones=getList(),byId=new Map(bones.map(b=>[b.id,b]));
      const canOwn=b=>{for(let x=b;x;x=byId.get(x.parent))if(x.id===item.id)return false;return true;};
      parentBone.replaceChildren(option('','SVG 根坐标'),...bones.filter(canOwn).map(b=>option(b.id)));parentBone.value=item.parent??'';
    }
    redraw();
  }
  function refresh(force=false,id=items.value) {
    const entries=getList();
    items.replaceChildren(option('','新条目'),...entries.map(v=>option(v.id,v.id)));items.value=entries.some(v=>v.id===id)?id:'';
    if (force||body.value===loaded||loaded==null) pick();
  }
  const run=fn=>async()=>{try{await fn();}catch(e){notify(e.message);}};
  kind.onchange=()=>refresh(true);items.onchange=pick;
  create.onclick=()=>{items.value='';pick();if(kind.value==='slider')slider.focus();else body.focus();};
  locate.onclick=()=>{if(current()?.target)select(current().target);};
  apply.onclick=run(async()=>{
    const cmd=JSON.parse(body.value);if(!String(cmd.op).startsWith(kind.value+'.'))throw Error('请在对应建模类别中应用命令');
    await dispatch(cmd);refresh();items.value=cmd.id??cmd.value?.id??'';pick();
  });
  drop.onclick=run(async()=>{await dispatch({op:kind.value+'.remove',id:items.value});items.value='';refresh(true);});
  for(const [button,step] of [[up,-1],[down,1]])button.onclick=run(async()=>{
    await dispatch({op:'constraint.move',id:items.value,index:getList().indexOf(current())+step});refresh(true);
  });
  reparent.onclick=run(async()=>{await dispatch({op:'skeleton.reparent',id:items.value,parent:parentBone.value||null,keepWorld:preserve.checked});refresh(true);});
  automatic.onclick=run(async()=>{
    const draft=JSON.parse(body.value),id=draft.value?.id??draft.id,target=draft.value?.target??selected();
    const {bounds,localToRoot}=measureModelingSource(model(),target);
    const existing=getList().find(s=>s.id===id&&s.target===target&&s.mesh);
    const options=autoWeights.read(),outline=autoWeights.outline();
    if(outline&&!existing){
      options.expectRevision=model().revision;
      options.mesh=await alphaCage(model(),target,{bounds,localToRoot},outline.density,outline.refine);
    }
    await dispatch(existing?{op:'skin.rebind',id,localToRoot,reweight:true,...options}:{op:'skin.auto',id,value:{id,target},bounds,localToRoot,...options});
    refresh();items.value=id;pick();
  });
  fit.onclick=run(async()=>{
    const s=current();if(!s?.mesh)throw Error('请先选择已绑定的网格');
    const {bounds}=measureModelingSource(model(),s.target);await dispatch({op:'skin.rebind',id:s.id,bounds});refresh(true);
  });
  section.addEventListener('toggle',()=>{if(section.open&&!items.value&&body.value===loaded)template();});
  function openTool(route){
    const [category,tool]=route.split(':');
    if(loaded!==null&&body.value!==loaded){
      showCommand(true);notify('已保留未应用的建模命令，请先核对当前编辑');return body;
    }
    const list=model().rig[modelingCollections[category]]??[];
    const choices=list.filter(item=>{
      if(tool==='mesh')return item.mesh;
      if(tool==='mapping')return item.mappings;
      if(tool==='follow')return item.mixes;
      return !tool||item.type===tool;
    });
    const target=selected();
    const entry=choices.find(v=>v.id===items.value&&kind.value===category)??
      choices.find(v=>target&&(v.target===target||v.targets?.includes(target)))??choices[0];
    const id=entry?.id??'';
    if(kind.value!==category||items.value!==id){
      kind.value=category;refresh(true,id);
    }
    if(tool==='mesh'&&!entry){
      notify('此工程还没有带网格的表面蒙皮，先建立网格再使用该工具');return items;
    }
    return null;
  }
  refresh(true);const update=()=>refresh();update.observe=showIk;
  update.modelTools={kind,open:openTool};return update;
}
