import {documentSession} from './model.mjs';
import {mountDrawing} from './runtime.mjs';
import {pinCanvas} from './structure-pin-canvas.mjs';
import {pinAssist} from './structure-pin-assist.mjs';
import {pinChoices,pinPlan} from './structure-pin.mjs';

function createPanel(){
  const panel=document.createElement('dialog');
  panel.className='pin-panel';panel.setAttribute('aria-label','绘片与支点');
  panel.innerHTML=`<div class="pin-head"><b>绘片与支点</b><button data-back>取消</button></div>
    <p>Shift 选组，「联选」或 Ctrl 增减跟随件。拖动可从白色支点重画轴。未选片时「姿态稿」会查找移动件。</p>
    <div class="pin-controls">
      <div class="pin-prior"><label>要替换的绑定<select data-old><option value="">新增，保留已有绑定</option></select></label>
        <button data-reload disabled title="丢弃当前选择与试摆轴，载入原绑定">载入原组</button></div>
      <label>可动归属<select data-kind></select></label>
      <label>驱动参数<input type="text" data-param></label>
    </div>
    <div class="pin-assist">
      <button data-window>框选动作</button>
      <select aria-label="范围内可见绘片" data-candidates></select>
      <button data-estimate title="用可见部分的主方向估轴">估轴</button>
      <button data-pose title="选择相同画幅、同名绘片的另一张 SVG，按运动求出支点">姿态稿</button>
      <input type="file" data-pose-file accept=".svg,image/svg+xml" aria-label="第二姿态 SVG" hidden>
      <button data-reverse>反向</button>
      <button data-place>点定支点</button>
    </div>
    <div class="pin-views">
      <section><div class="pin-head"><strong data-name>原稿</strong><button data-extend aria-pressed="false" title="保留轴，点绘片增减跟随件。也可按 Ctrl 或 Command 点选。">联选</button><button data-focus>聚焦绘片</button></div><div data-source></div></section>
      <section><div class="pin-head"><b>试摆</b><output data-value></output></div><div data-sample></div></section>
    </div>
    <label class="pin-range">试摆参数<input type="range" step="any" data-range disabled></label>
    <div class="pin-actions"><output data-info role="status"></output><button data-apply disabled>应用绑定</button></div>`;
  document.body.append(panel);panel.onclose=()=>panel.remove();
  return panel;
}

function previewPlayer(host,range,display){
  const root=host.attachShadow({mode:'open'});
  let drawing,key;
  function play(){
    if(!drawing)return;
    display.textContent=key+' = '+Number(range.valueAsNumber.toFixed(3));
    drawing.draw({[key]:range.valueAsNumber});
  }
  function frame(view){drawing?.svg.setAttribute('viewBox',view.join(' '));}
  range.oninput=play;
  return {frame,clear(){
      const hint=document.createElement('p');hint.textContent='框选估轴或拖出轴后试摆';
      hint.style.cssText='display:grid;place-items:center;color:#667f88;height:100%;margin:0';
      drawing=null;root.replaceChildren(hint);range.disabled=true;display.textContent='';
    },
    show(draft,param,view,target){
      const limits=draft.rig.parameters[param],was=range.valueAsNumber;
      range.min=limits.min;range.max=limits.max;
      range.value=target??(param===key?was:limits.max);
      key=param;range.disabled=false;
      drawing=mountDrawing(root,draft);frame(view);play();
    }};
}

export function openPinPanel({model,selected,parameter,initialKind,note,dispatch,onSave}){
  const m=model(),rev=m.revision,panel=createPanel(),field=k=>panel.querySelector('[data-'+k+']');
  const old=field('old'),kind=field('kind'),param=field('param'),apply=field('apply'),info=field('info');
  const player=previewPlayer(field('sample'),field('range'),field('value')),choices=pinChoices(m);
  for(const c of choices)old.add(new Option(c.targets.join(' + ')+' · '+c.parameter,c.id));
  kind.add(new Option('选择归属',''));
  for(const [key,text] of Object.entries({accessory:'配饰',clothing:'衣物',hair:'头发',strand:'发束',skin:'皮肤',face:'面部',body:'躯干'}))
    kind.add(new Option(text,key));
  if(kind.querySelector('[value="'+initialKind+'"]'))kind.value=initialKind;
  param.value=parameter;
  let targets=[],axis,frame=m.view,command,local=false,edited=false;
  const extend=field('extend');
  extend.onclick=()=>extend.setAttribute('aria-pressed',extend.getAttribute('aria-pressed')!=='true');
  function update(){preview();assist.sync();}
  function preview(){
    command=null;player.clear();apply.disabled=true;
    if(!targets.length||!axis){info.textContent=!targets.length?'请点选绘片，或用姿态稿查找移动件':'请从支点拖到骨端';return;}
    try{
      if(model()!==m||m.revision!==rev)throw Error('工程已更新，请重新打开');
      const key=param.value.trim();
      const plan=pinPlan(m,{targets,replace:old.value,kind:kind.value,parameter:key,...axis,note});
      const draft=documentSession(structuredClone(m));draft.dispatch(plan);
      const gain=plan.commands.at(-1).gain??1;
      const target=axis.angle===undefined||!gain?undefined:axis.angle/gain;
      player.show(draft.model,key,frame,target);
      const removed=choices.find(c=>c.id===old.value)?.targets.filter(t=>!targets.includes(t))??[];
      info.textContent=(removed.length?'将解除 '+removed.join('、')+' 的刚性绑定。':'')+' 支点 '+axis.root.map(v=>Number(v.toFixed(2))).join('，');
      if(axis.angle!==undefined){
        const {min,max}=draft.model.rig.parameters[key];
        const warn=target===undefined||target<min||target>max;
        info.textContent+=' · '+axis.count+' 点 · '+Number(axis.angle.toFixed(3))+'° · 最大偏差 '+Number(axis.maxError.toPrecision(4))+
          (warn?' · 原驱动范围无法达到示范角度':'');
      }
      command=plan;apply.disabled=false;
    }catch(e){info.textContent=e.message;}
  }
  panel.showModal();
  const canvas=pinCanvas(field('source'),m,{
    focus:view=>{frame=view;player.frame(view);},
    extend:()=>extend.getAttribute('aria-pressed')==='true',
    choose:(ids,kept,suggested)=>{
      targets=ids;axis=kept&&{root:kept.root,tip:kept.tip};edited=Boolean(kept);
      const label=field('name');
      label.title=ids.join(' + ');
      label.textContent=ids.length>1?ids.length+' 片 · '+label.title:ids.length?'原稿 · '+ids[0]:'原稿';
      const part=m.structure?.parts.find(p=>p.id===ids[0]);
      if(!suggested&&!old.value&&part&&ids.length===1&&kind.querySelector('[value="'+part.kind+'"]'))kind.value=part.kind;
      field('focus').disabled=!ids.length&&!local;update();
    },
    change:a=>{axis=a;edited=true;update();},
    windowSelected:region=>assist.analyze(region)
  });
  const assist=pinAssist(panel,m,canvas,field,()=>({target:targets[0],targets,axis,ready:Boolean(command)}),update);
  field('back').onclick=()=>panel.close();
  field('focus').disabled=true;
  field('focus').onclick=()=>{local=!local;canvas.setFrame(local);field('focus').textContent=local?'完整原稿':'聚焦绘片';};
  const reload=field('reload');
  function loadPrior(){
    const c=choices.find(c=>c.id===old.value);
    if(!c||!canvas.select(c.targets,true))return;
    kind.value=c.kind;
    if(c.axis)canvas.setAxis(c.axis);
    else update();
    if(local)canvas.setFrame(true);
    edited=false;
  }
  reload.onclick=loadPrior;
  old.onchange=()=>{
    const c=choices.find(c=>c.id===old.value);
    reload.disabled=!c;
    param.readOnly=Boolean(c);param.value=c?.parameter??parameter;
    apply.textContent=c?'替换绑定':'应用绑定';
    if(c&&!edited)loadPrior();
    else update();
  };
  kind.onchange=param.oninput=update;
  apply.onclick=async()=>{
    if(!command)return;
    apply.disabled=true;
    try{
      const id=command.commands.at(-1).id;
      await dispatch(command);panel.close();onSave(id,targets[0],param.value.trim());
    }catch(e){info.textContent=e.message;apply.disabled=false;}
  };
  update();canvas.select(selected);
}
