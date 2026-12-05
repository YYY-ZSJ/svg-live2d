import {regularCage} from './keyforms.mjs';

const tag=(name,text)=>{const n=document.createElement(name);if(text!==undefined)n.textContent=text;return n;};
const neutral=(p)=>p.default??Math.max(p.min,Math.min(0,p.max));
const initialKeys=p=>[...new Set([p.min,neutral(p),p.max])].join(', ');
const defaultAxis={min:-1,max:1};
const visibleKeys=9;

export function gridCommands(model,{id,target,axes,bounds,pivot,cols=2,rows=2}){
  if(!id||!target)throw Error('请填写关键形状 ID 并选择源 SVG 对象');
  const rig=model.rig;
  if(rig.forms?.some(f=>f.id===id))throw Error('关键形状 ID 已存在 '+id);
  if(axes.length!==2||axes.some(a=>!a.parameter)||axes[0].parameter===axes[1].parameter)throw Error('需要两个不同的参数轴');
  const commands=[];
  for(const {parameter,keys} of axes){
    if(keys.length<2||keys.some((x,i)=>!Number.isFinite(x)||i&&x<=keys[i-1]))throw Error('每轴至少填写两个严格递增的数值 '+parameter);
    const p=Object.hasOwn(rig.parameters,parameter)?rig.parameters[parameter]:null;
    if(p&&(keys[0]<p.min||keys.at(-1)>p.max))throw Error('格点超出已有参数范围 '+parameter);
    if(!p)commands.push({op:'param.set',id:parameter,value:{min:keys[0],max:keys.at(-1)}});
  }
  const skin=rig.skins?.find(s=>s.target===target);
  if(!skin?.mesh){
    if(rig.curves?.some(c=>c.target===target)||rig.meshLinks?.some(l=>l.target===target))throw Error('目标已有派生材质网格，请选择其主网格或独立的绘图对象');
    if(![cols,rows].every(n=>Number.isSafeInteger(n)&&n>=1&&n<=32))throw Error('控制笼每轴需要 1 到 32 个单元');
    if(!Array.isArray(bounds)||bounds.length!==4||!bounds.every(Number.isFinite)||bounds[2]<=0||bounds[3]<=0)throw Error('控制笼需要可测量的源对象边界');
    const base='material-'+target;let skinId=skin?.id??base,k=2;
    while(!skin&&rig.skins?.some(s=>s.id===skinId))skinId=base+'-'+k++;
    commands.push({op:'skin.set',value:{...skin,id:skinId,target,mesh:regularCage(...bounds,cols,rows)}});
  }
  commands.push({op:'form.set',value:{id,target,axes,pivot,keys:[]}});
  return {op:'batch',expectRevision:model.revision,commands};
}

export function mountGridCreator(host,{model,selected,measure,dispatch,notify,onSaved}){
  const panel=tag('details'),summary=tag('summary','创建二维关键形状与控制笼');
  panel.append(summary);host.append(panel);
  function field(title,value,type='text'){
    const label=tag('label',title),input=tag('input');
    input.type=type;input.value=value;input.setAttribute('aria-label',title);label.append(input);panel.append(label);return input;
  }
  const id=field('二维关键形状 ID',''),target=field('格点作用的 SVG 对象','');
  const use=tag('button','使用所选 SVG 对象');panel.append(use);
  const options=tag('datalist');options.id='modeling-form-parameter-options';panel.append(options);
  const axes=['横','纵'].map((name,i)=>{
    const parameter=field(name+'轴参数 ID',i?'pitch':'yaw'),keys=field(name+'轴格点值',initialKeys(defaultAxis));
    parameter.setAttribute('list',options.id);
    parameter.onchange=()=>{const p=model().rig.parameters[parameter.value.trim()];if(p)keys.value=initialKeys(p);};
    return {parameter,keys};
  });
  const cols=field('新控制笼列数',2,'number'),rows=field('新控制笼行数',2,'number');
  for(const n of [cols,rows]){n.min=1;n.max=32;n.step=1;}
  const save=tag('button','建立二维格点与控制笼');panel.append(save);
  use.onclick=()=>{target.value=selected()??'';};
  panel.ontoggle=()=>{
    if(!panel.open)return;
    if(!target.value)use.click();
    options.replaceChildren(...Object.keys(model().rig.parameters).map(k=>new Option(k,k)));
    if(!id.value){const forms=model().rig.forms??[];let i=1;while(forms.some(f=>f.id==='form-'+i))i++;id.value='form-'+i;}
  };
  save.onclick=async()=>{
    try{
      const m=model(),targetId=target.value.trim(),form=id.value.trim();
      const {bounds,center}=measure(m,targetId);
      const spans=axes.map(({parameter,keys})=>({parameter:parameter.value.trim(),keys:keys.value.trim().split(/[,\s，]+/u).filter(Boolean).map(Number)}));
      await dispatch(gridCommands(m,{id:form,target:targetId,axes:spans,bounds,pivot:center,cols:cols.valueAsNumber,rows:rows.valueAsNumber}));
      onSaved(form);
    }catch(e){notify(e.message);}
  };
  return kind=>{panel.hidden=kind!=='form';};
}

function aroundCurrent(keys,value){
  const start=Math.max(0,Math.min(keys.indexOf(value)-Math.floor(visibleKeys/2),keys.length-visibleKeys));
  return keys.slice(start,start+visibleKeys);
}

export function appendFormGrid(host,form,positions,{choose,apply,clear}){
  const [x,y]=form.axes;if(!y)return;
  const xs=aroundCurrent(x.keys,positions[0]),ys=aroundCurrent(y.keys,positions[1]).reverse();
  const occupied=new Set(form.keys.map(k=>k.at.join(','))),table=tag('table'),pane=tag('div');
  pane.style.overflowX='auto';table.setAttribute('aria-label','二维关键形状格点');
  const caption=table.createCaption();
  caption.textContent='横轴 '+x.parameter+' · 纵轴 '+y.parameter+'　● 已修形　○ 未修形';
  if(xs.length<x.keys.length||ys.length<y.keys.length)caption.append('（当前附近格点，可用轴列表跳转）');
  const head=table.createTHead().insertRow();head.append(tag('th',y.parameter+' / '+x.parameter),...xs.map(v=>tag('th',v)));
  const body=table.createTBody();
  for(const b of ys){
    const row=body.insertRow();row.append(tag('th',b));
    for(const a of xs){
      const at=[a,b,...positions.slice(2)],active=a===positions[0]&&b===positions[1],saved=occupied.has(at.join(','));
      const button=tag('button',saved?'●':'○');button.type='button';button.title=saved?'已修形':'未修形';
      button.setAttribute('aria-label',x.parameter+'='+a+'，'+y.parameter+'='+b);button.setAttribute('aria-pressed',active);
      button.style.cssText='padding:.2em .45em;min-width:2em;'+(active?'outline:2px solid #007985;outline-offset:-2px;':'');
      button.onclick=()=>choose(at);row.insertCell().append(button);
    }
  }
  const preview=tag('button','在角色上应用格点姿态'),remove=tag('button','清除当前格点修形');
  preview.onclick=apply;remove.onclick=clear;remove.disabled=!occupied.has(positions.join(','));
  pane.append(table);host.append(pane,preview,remove);
}
