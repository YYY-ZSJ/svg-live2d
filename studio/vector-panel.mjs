import {editableStyles,effectiveStyle} from './vector-style.mjs';
import {shapeTags} from './vector-objects.mjs';
import {mountSelectionPanel} from './vector-selection-panel.mjs';
import {mountTopologyPanel} from './vector-topology-panel.mjs';
import {mountBooleanPanel} from './vector-boolean-panel.mjs';
import {mountStencilPanel} from './vector-stencil-panel.mjs';
import {mountPivotPanel} from './vector-pivot-panel.mjs';
import {mountGradientPanel} from './vector-gradient-panel.mjs';

const shapeDefaults={
  path:{d:'M0 0 L30 0 L15 25 Z'}, rect:{width:'30',height:'20'}, circle:{r:'12',cx:'15',cy:'15'},
  image:{width:'64',height:'64'},text:{x:'0',y:'16','font-size':'16'},
  ellipse:{rx:'16',ry:'9',cx:'16',cy:'10'}, line:{x2:'30',y2:'20',stroke:'#333'},
  polygon:{points:'0,20 15,0 30,20'}, polyline:{points:'0,20 15,0 30,20',fill:'none',stroke:'#333'},
  pattern:{width:'12',height:'12',patternUnits:'userSpaceOnUse'},mask:{maskUnits:'userSpaceOnUse'}
};
export function mountVectorPanel(ctx) {
  const {host,model,index,selected,select,dispatch,notify,svg}=ctx;
  let current='',lastExternal='',lastRevision=-1;
  function node(tag,content,parent) {
    const el=document.createElement(tag);if(content)el.textContent=content;parent?.append(el);return el;
  }
  function details(title,parent) {
    const el=node('details','',parent);node('summary',title,el);return el;
  }
  function input(parent,title,value='',type='text') {
    const label=node('label',title,parent),el=node('input','',label);
    Object.assign(el,{type,value});el.setAttribute('aria-label',title);if(type==='number')el.step='any';return el;
  }
  function area(parent,title,initial='') {
    const label=node('label',title,parent),el=node('textarea','',label);
    el.value=initial;el.rows=3;el.style.width='100%';el.setAttribute('aria-label',title);return el;
  }
  function choices(parent,label,items) {
    const field=node('label',label,parent),el=node('select','',field);
    el.setAttribute('aria-label',label);
    for(const v of items){const opt=node('option',v,el);opt.value=v;}
    return el;
  }
  function button(parent,label,act) {
    const el=node('button',label,parent);el.type='button';
    el.onclick=async()=>{try{await act();refresh();}catch(e){notify(e.message);}};
    return el;
  }
  const main=details('SVG 对象与资源',host);
  const refreshSelection=mountSelectionPanel({...ctx,host:main});
  const refreshTopology=mountTopologyPanel({...ctx,host:main});
  const refreshBoolean=mountBooleanPanel({...ctx,host:main});
  const refreshStencil=mountStencilPanel({...ctx,host:main});
  const refreshPivot=mountPivotPanel({...ctx,host:main});
  const refreshGradient=mountGradientPanel({...ctx,host:main});
  const find=input(main,'查找对象 ID 或类型');
  const list=choices(main,'对象',[]);
  const info=node('code','',main);
  function search() {
    const q=find.value.trim().toLowerCase(),items=[];
    for(const [id,n] of index()){
      if((!q || id.toLowerCase().includes(q) || n[0].toLowerCase().includes(q)) && items.length<80)items.push([id,n[0]]);
    }
    if(current && index().has(current) && !items.some(([id])=>id===current))items.unshift([current,index().get(current)[0]]);
    list.replaceChildren();
    for(const [id,tag] of items){const opt=node('option',tag+' · '+id,list);opt.value=id;}
    list.value=current;
  }
  const appearance=details('外观与属性',main);
  const property=choices(appearance,'样式属性',editableStyles),value=input(appearance,'呈现值');
  button(appearance,'应用样式',()=>dispatch({op:'style',id:current,name:property.value,value:value.value}));
  button(appearance,'恢复继承',()=>dispatch({op:'style',id:current,name:property.value,value:null}));
  const attr=input(appearance,'SVG 属性','d'),literal=area(appearance,'源属性值');
  button(appearance,'写入属性',()=>dispatch({op:'attr',id:current,name:attr.value.trim(),value:literal.value}));
  button(appearance,'移除属性',()=>dispatch({op:'attr',id:current,name:attr.value.trim(),value:null}));
  const transform=input(appearance,'局部变换');
  button(appearance,'应用变换',()=>dispatch({op:'transform',id:current,value:transform.value.trim()||null}));
  const content=area(appearance,'所选文字内容','');
  const changeText=button(appearance,'写入文字内容',()=>dispatch({op:'text',id:current,value:content.value}));

  const layers=details('创建与组织',main),tag=choices(layers,'元素类型',shapeTags),newId=input(layers,'新对象 ID');
  const parent=input(layers,'目标父 ID（留空为根）'),before=input(layers,'插在同级 ID 前（留空为末尾）');
  const attrs=area(layers,'初始属性（JSON）',JSON.stringify(shapeDefaults.path));
  const initialText=area(layers,'初始文字内容','');
  const textTag=()=>['text','tspan'].includes(tag.value);
  initialText.parentElement.hidden=true;
  tag.onchange=()=>{attrs.value=JSON.stringify(shapeDefaults[tag.value]??{});initialText.parentElement.hidden=!textTag();};
  button(layers,'创建',async()=>{
    const id=newId.value.trim();
    await dispatch({op:'create',tag:tag.value,id,parent:parent.value.trim()||null,before:before.value.trim()||null,attrs:JSON.parse(attrs.value||'{}'),...(textTag()?{text:initialText.value}:{})});
    return choose(id);
  });
  button(layers,'复制选中对象',async()=>{
    const id=newId.value.trim();if(!id)throw Error('请填写副本 ID');
    await dispatch({op:'duplicate',id:current,newId:id});return choose(id);
  });
  button(layers,'调整绘制顺序',()=>dispatch({op:'reorder',id:current,before:before.value.trim()||null}));
  button(layers,'移动到父层',()=>dispatch({op:'reparent',id:current,parent:parent.value.trim()||null,before:before.value.trim()||null}));
  const members=input(layers,'同级分组成员 ID（空格分隔）');
  async function group(splitRuns){
    const id=newId.value.trim(),text=members.value.trim(),ids=text?text.split(/\s+/):ctx.getSelection();
    await dispatch({op:'group',id,members:ids,splitRuns});
    if(!splitRuns)return choose(id);
    const selectedIds=new Set(ids);
    const groups=[...index()].filter(([,n])=>n[0]==='g'&&n.slice(2).some(c=>Array.isArray(c)&&selectedIds.has(c[1].id)));
    return ctx.setSelection(groups.map(([name])=>name));
  }
  button(layers,'建立分组',()=>group(false));
  button(layers,'按绘制顺序分段编组',()=>group(true));
  button(layers,'解除分组',()=>dispatch({op:'ungroup',id:current}));
  button(layers,'删除选中对象',()=>dispatch({op:'delete',id:current}));

  const resources=details('渐变、裁剪与蒙版',main),reference=input(resources,'资源 ID');
  for(const [name,title] of [['fill','渐变填充'],['clip-path','裁剪'],['mask','蒙版']]) {
    button(resources,'应用'+title,()=>dispatch({op:'style',id:current,name,value:'url(#'+reference.value.trim()+')'}));
  }
  const stopIndex=input(resources,'所选渐变的色标序号','0','number'),offset=input(resources,'位置（0 至 1）','0','number');
  const stopColor=input(resources,'色标颜色','#222222'),opacity=input(resources,'不透明度','1','number');
  for(const [action,title] of [['set','修改色标'],['insert','插入色标'],['delete','删除色标']]) {
    button(resources,title,()=>dispatch({op:'gradient-stop',id:current,index:stopIndex.valueAsNumber,action,
      color:stopColor.value,offset:offset.valueAsNumber,opacity:opacity.valueAsNumber}));
  }
  const sheet=details('内嵌样式表',main),sheetNo=input(sheet,'文档中的样式表序号','0','number'),css=area(sheet,'CSS 规则');
  function showSheet() {
    const sheets=[];
    function visit(n){if(!Array.isArray(n))return;if(n[0]==='style')sheets.push(n);else for(let i=2;i<n.length;i++)visit(n[i]);}
    visit(model().source.svg);css.value=sheets[sheetNo.valueAsNumber]?.slice(2).join('')??'';
  }
  sheetNo.onchange=showSheet;
  sheet.ontoggle=()=>{if(sheet.open)showSheet();};
  button(sheet,'保存样式表',()=>dispatch({op:'stylesheet',sheetIndex:sheetNo.valueAsNumber,value:css.value}));
  function inspect() {
    const n=index().get(current);
    info.textContent=n?n[0]+' · '+current:'';
    value.value=n?effectiveStyle(svg(),current,property.value):'';
    literal.value=n?.[1][attr.value]??'';transform.value=n?.[1].transform??'';
    const text=!!n&&['text','tspan'].includes(n[0]),runs=text&&n.slice(2).some(Array.isArray);
    content.parentElement.hidden=changeText.hidden=!text;content.disabled=changeText.disabled=runs;
    content.value=text?n.slice(2).filter(s=>typeof s==='string').join(''):'';
    content.title=runs?'选择具体的 tspan 以保留它的独立位置和样式':'';
  }
  async function choose(id) {
    if(!index().has(id))return;current=id;
    await select(id);
    lastExternal=selected();search();inspect();
  }
  function refresh() {
    refreshSelection();refreshTopology();refreshBoolean();refreshStencil();refreshPivot();refreshGradient();
    const external=selected(),rev=model().revision,changed=external!==lastExternal;
    if(changed || !index().has(current))current=index().has(external)?external:(index().keys().next().value??'');
    lastExternal=external;
    if(rev!==lastRevision || changed || !list.options.length) {
      lastRevision=rev;search();inspect();if(sheet.open)showSheet();
    }
  }
  find.oninput=search;list.onchange=()=>choose(list.value).catch(e=>notify(e.message));
  property.onchange=inspect;attr.oninput=()=>{literal.value=index().get(current)?.[1][attr.value]??'';};
  main.ontoggle=()=>{if(main.open){refresh();inspect();}};
  refresh.locatePoint=p=>{main.open=true;refreshTopology.locate(p);};
  return refresh;
}
