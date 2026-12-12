import {inspectStructure,reviewCommands} from './structure-inspection.mjs';
import {mountReviewView,reviewFrame} from './structure-compare-view.mjs';

const tag=(name,text)=>{const node=document.createElement(name);if(text!=null)node.textContent=text;return node;};
function labeled(host,title,control){
  control.setAttribute('aria-label',title);const label=tag('label',title);label.append(control);host.append(label);return control;
}

export function addStructureComparison(host,{model,part,parameter,control,note,dispatch,notify}){
  const panel=tag('details');panel.append(tag('summary','局部候选与绑定影响'));host.append(panel);
  const status=tag('output');status.setAttribute('aria-label','结构复核依据');status.style.whiteSpace='pre-line';panel.append(status);
  const cards=tag('div');panel.append(cards);cards.style.cssText='display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,165px),1fr));gap:6px';
  const tint=labeled(panel,'高亮原图可见部分',tag('input'));tint.type='checkbox';tint.checked=true;
  const range=labeled(panel,'两个候选的比较参数值',tag('input'));range.type='range';range.step='any';
  const current=tag('output');panel.append(current);
  const bind=labeled(panel,'采用时同时写入所列绑定',tag('input'));bind.type='checkbox';
  const results=tag('output');results.setAttribute('aria-label','结构确认与撤销记录');results.style.whiteSpace='pre-line';panel.append(results);
  let report=null,revision=-1,currentModel,partId='',settings='',views=[];
  const sides=['左','右'].map((name,i)=>{
    const card=tag('section');cards.append(card);
    const select=labeled(card,name+'侧结构候选',tag('select')),area=tag('div');
    area.style.cssText='height:150px;width:100%;background:#f4f3ef;border:1px solid #c6c8bf';card.append(area);
    const shadow=area.attachShadow({mode:'open'}),info=tag('small'),accept=tag('button','采用'+name+'侧结构');
    info.style.whiteSpace='pre-line';info.style.display='block';card.append(info,accept);
    select.onchange=()=>{render();};
    accept.onclick=async()=>{
      try{
        const live=model();
        if(live.revision!==revision)throw Error('复核期间工程已变化，请重新查看候选');
        const command=reviewCommands(live,report.id,select.value,{parameter:parameter(),control:control(),bind:bind.checked,note:note()});
        await dispatch(command);refresh();
      }catch(e){notify(e.message);}
    };
    return {card,select,shadow,info,accept};
  });
  function describe(){
    const rows=report.bindings.map(b=>b.type+'/'+b.id),connections=report.connections.map(c=>[c.id??c.type,c.status].filter(Boolean).join(' '));
    status.textContent=['可见对象　'+report.visible.targets.join('、'),
      '隐藏补全部件　'+(report.completion.targets.join('、')||'缺少几何')+'（'+report.completion.basis+'）',
      '相关连接　'+(connections.join('、')||'无已记录连接'),'逻辑父子　'+(report.relatedParts.join('、')||'无已记录关系'),
      '已有绑定　'+(rows.join('、')||'无直接相关记录')].join('\n');
    if(report.fragments.length>1){
      const pieces=report.fragments.map(f=>f.target+'　'+(f.sourceParent??'根')+'['+f.sourceElementIndex+']'+
        (f.material?'　'+f.material.kind+'/'+f.material.id:'')+(f.localOrders.length?'　局部绘序 '+f.localOrders.join('、'):''));
      status.textContent+='\n源绘图片段（同级元素序号从 0 起）\n'+pieces.join('\n');
    }
    results.textContent=report.history.length?report.history.map(h=>'#'+h.entry+' '+(h.applied?'已应用':'已撤回')+
      (h.source==='agent-review'?' · 智能体复核':'')+' · '+h.status+' '+h.kind+(h.note?' · '+h.note:'')).join('\n'):'尚无局部确认记录';
  }
  function sample(){
    const v=range.valueAsNumber;current.textContent=parameter()+' = '+Number(v.toFixed(3));
    for(const view of views)if(view)view.sample(v);
  }
  function render(){
    views=[];if(!report)return;
    const m=model(),key=parameter(),method=control(),frame=reviewFrame(m.view,report);
    for(const side of sides){
      const c=report.candidates.find(a=>a.id===side.select.value);
      side.card.hidden=!c;if(!c){side.shadow.replaceChildren();continue;}
      let command;
      if(c.sourceState==='current')command=reviewCommands(m,report.id,c.id);
      const view=mountReviewView(side.shadow,m,report,c,command,{parameter:key,control:method,frame,tint:tint.checked});
      views.push(view);
      side.info.textContent=[c.origin+' · '+c.value.kind,...c.evidence,c.sourceState==='conflicting-visible-points'?'原画中的局部材质标记与整件候选有冲突':'',c.displayAxis?'静止轴　'+c.displayAxis.basis:'',
        view.failure?'未试绑　'+view.failure:'试绑　'+view.edits.join('、')].filter(Boolean).join('\n');
      side.accept.disabled=!command||c.value.kind==='unknown'||(bind.checked&&Boolean(view.failure));
    }
    sample();
  }
  function refresh(force=false){
    if(!panel.open){report=null;views=[];sides.forEach(s=>s.shadow.replaceChildren());return;}
    const m=model(),p=part(),newSettings=parameter()+'|'+control();
    if(!force&&report&&m===currentModel&&m.revision===revision&&partId===p?.id&&settings===newSettings)return;
    const samePart=partId===p?.id,sameParameter=settings.split('|')[0]===parameter();
    currentModel=m;revision=m.revision;partId=p?.id;settings=newSettings;
    if(!p){report=null;status.textContent='选择一个结构部件以查看局部候选。';results.textContent='';views=[];sides.forEach(s=>{s.card.hidden=true;s.shadow.replaceChildren();});return;}
    report=inspectStructure(m,p.id);describe();
    const limits=m.rig.parameters[parameter()]??{min:-20,max:20},was=range.valueAsNumber;
    range.min=limits.min;range.max=limits.max;
    range.value=String(Math.max(limits.min,Math.min(limits.max,sameParameter&&Number.isFinite(was)?was:0)));
    for(const [i,side] of sides.entries()){
      const prev=side.select.value;
      side.select.replaceChildren(...report.candidates.map(c=>new Option(c.label+' · '+c.value.kind,c.id)));
      side.select.value=samePart&&report.candidates.some(c=>c.id===prev)?prev:report.candidates[i]?.id??'';
    }
    render();
  }
  const safe=fn=>()=>{try{fn();}catch(e){notify(e.message);}};
  tint.onchange=bind.onchange=safe(render);range.oninput=safe(sample);panel.ontoggle=safe(()=>refresh(true));
  return safe(refresh);
}
