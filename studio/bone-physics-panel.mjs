import {defaultStepRate} from './bone-physics-step.mjs';
import {physicsDefaults,activePhysicsChannels} from './bone-physics.mjs';

const labels={stiffness:'刚度',retention:'速度保留率（每 1/60 秒）',rate:'物理步率（Hz）',speedLimit:'输入速度上限（每秒）',
  frequency:'自然频率（Hz）',damping:'阻尼比',mass:'质量',inertia:'惯性系数',mix:'整体混合',
  wind:'水平风',gravity:'竖直重力',forceX:'附加推力 X',forceY:'附加推力 Y',xMix:'横移响应',yMix:'纵移响应',
  angleMix:'旋转响应',scaleXMix:'横向伸缩响应',scaleYMix:'纵向伸缩响应',shearMix:'剪切响应',
  limit:'最大偏移距离',resetDistance:'瞬移复位距离'};
const presets={
  hair:{frequency:2.8,damping:.5,gravity:220,angleMix:.75},
  cape:{frequency:3.2,damping:.63,gravity:270,wind:-160,inertia:.8,angleMix:.68,scaleXMix:.09,scaleYMix:.05,shearMix:.08},
  accessory:{frequency:4.2,damping:.32,gravity:450,angleMix:.9,xMix:.15,yMix:.12}
};

export function mountBonePhysics(host,{model,dispatch,notify,onSave}){
  const panel=document.createElement('details');
  panel.dataset.modelTool='constraint:physics';panel.dataset.keywords='骨物理 风 重力 惯性';
  panel.innerHTML=`<summary>骨骼物理与惯性</summary>
    <label>物理约束 ID<input name="id"></label><label>物理目标骨<select name="bone"></select></label>
    <label>部位预设<select name="preset"><option value="hair">发束</option><option value="cape">披风</option>
    <option value="accessory">悬挂饰物</option></select></label><button data-preset>读取预设</button>
    <label>物理求解方式<select name="solver"><option value="spring">频率与阻尼比</option><option value="steps">刚度与速度保留率</option></select></label>
    <label>骨局部跟随点<input name="tip" placeholder="留空采用骨端，如 -42, 0"></label>
    <label>附加外力方向<select name="space"><option value="world">世界坐标</option><option value="parent">父骨坐标</option>
    <option value="bone">自身骨坐标</option></select></label>
    <label><input name="warm" type="checkbox">用上一循环末段预热</label>
    <small>风向右，重力向下。力按源单位和秒计算。六个响应系数均可设为负值。可在约束属性轨设置外力、混合和复位键，复位序号变化即清空惯性。</small>`;
  host.append(panel);
  const field=name=>panel.querySelector('[name="'+name+'"]');
  for(const [key,title] of Object.entries(labels)){
    const e=document.createElement('input'),label=document.createElement('label');
    e.name=key;e.type='number';e.step='any';label.append(title,e);panel.append(label);
  }
  const apply=document.createElement('button'),status=document.createElement('output');
  apply.textContent='保存骨骼物理约束';status.setAttribute('aria-label','当前跟随偏移');panel.append(apply,status);
  let current;
  function showFields(){
    const solver=field('solver').value;
    const visible=new Set([...activePhysicsChannels({solver}),'mix','limit','resetDistance']);
    if(solver==='steps'){visible.add('rate');visible.add('speedLimit');}
    for(const key of Object.keys(labels))field(key).parentNode.hidden=!visible.has(key);
  }
  field('solver').onchange=showFields;
  function fill(item){
    const values={...physicsDefaults,mix:1,rate:defaultStepRate,...item};
    field('solver').value=values.solver??'spring';showFields();
    for(const key of Object.keys(labels))field(key).value=values[key]??'';
  }
  panel.querySelector('[data-preset]').onclick=()=>fill(presets[field('preset').value]);
  apply.onclick=async()=>{
    try{
      const id=field('id').value.trim(),bone=field('bone').value;
      if(id!==current?.id&&model().rig.constraints?.some(c=>c.id===id))throw Error('物理约束 ID 已存在');
      const value={...current,id,type:'physics',bone,space:field('space').value,initial:field('warm').checked?'cycle':'rest'};
      if(field('solver').value==='steps')value.solver='steps';else delete value.solver;
      if(field('tip').value.trim())value.tip=field('tip').value.trim().split(/[，,\s]+/).map(Number);else delete value.tip;
      for(const key of Object.keys(labels)){
        if(field(key).parentNode.hidden||field(key).value==='')delete value[key];else value[key]=field(key).valueAsNumber;
      }
      await dispatch({op:'constraint.set',value});onSave(id);
    }catch(e){notify(e.message);}
  };
  return {
    refresh(kind,item){
      panel.hidden=kind!=='constraint';if(panel.hidden)return;
      current=item?.type==='physics'?item:null;
      const {bones=[],constraints=[]}=model().rig;
      field('bone').replaceChildren(...bones.map(b=>new Option(b.id,b.id)));
      if(current)field('bone').value=current.bone;
      let i=1;while(constraints.some(c=>c.id==='spring-'+i))i++;
      field('id').value=current?.id??'spring-'+i;
      field('warm').checked=current?.initial==='cycle';field('space').value=current?.space??'world';
      field('tip').value=current?.tip?.join(', ')??'';fill(current??presets[field('preset').value]);
      apply.disabled=!bones.length;status.textContent='';
    },
    observe(result){
      if(panel.hidden||!panel.open||!current)return;
      const state=result?.modeling?.bonePhysics?.[current.id];
      status.textContent=state?'跟随偏移 '+state.offset.map(n=>n.toFixed(3)).join(', '):'请播放时间轴并检查套装是否启用';
    }
  };
}
