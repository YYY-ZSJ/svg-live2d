import {reparentDeformer} from './modeling-deformers.mjs';
import {mountWarpBrush} from './modeling-warp-brush.mjs';

export function mountDeformerPanel(host,{model,selected,dispatch,notify,measure,onSave,pause,observe,precision}){
  const section=document.createElement('details'),title=document.createElement('summary');
  section.dataset.modelTool='deformer';section.dataset.keywords='Warp 变形笔刷 推拉 膨胀 平滑 扩边';
  title.textContent='父子旋转与弯曲变形器';section.append(title);host.append(section);
  const field=(text,tag='input',options=[])=>{
    const label=document.createElement('label'),node=document.createElement(tag);
    if(tag==='select')for(const [v,s] of options)node.add(new Option(s,v));
    node.setAttribute('aria-label',text);label.append(text,node);section.append(label);return node;
  };
  const number=(text,initial)=>{const el=field(text);el.type='number';el.step='any';el.value=initial;return el;};
  const button=(text,fn)=>{const el=document.createElement('button');el.textContent=text;section.append(el);
    el.onclick=async()=>{try{await fn();}catch(e){notify(e.message);}};return el;};
  const id=field('变形器 ID'),kind=field('变形方式','select',[['rotation','局部旋转'],['warp','格点弯曲']]);
  const parent=field('上级变形器','select'),axis=field('变形参数','select');
  const extent=number('正向极值角度或格点位移',12),cols=number('控制格横向单元',2),rows=number('控制格纵向单元',3);
  let current,signature;
  const items=()=>model().rig.deformers??[];
  const create=button('建立变形器',async()=>{
    const target=selected();if(!target)throw Error('请先选中一个 SVG 对象来确定静止局部坐标系');
    const m=measure(model(),target),p=model().rig.parameters[axis.value],warp=kind.value==='warp',x=cols.valueAsNumber,y=rows.valueAsNumber;
    if(!p||![x,y].every(n=>Number.isInteger(n)&&n>=1&&n<=32)||!Number.isFinite(extent.valueAsNumber))throw Error('请检查参数、幅度和控制格单元数');
    const rest=Math.min(p.max,Math.max(p.min,model().pose[axis.value]??0));
    const keyValues=[...new Set([p.min,rest,p.max])],axes=[{parameter:axis.value,keys:keyValues}];
    const keys=keyValues.map(t=>{
      const a=t===rest?0:extent.valueAsNumber*(t<rest?-1:1);
      return {at:[t],value:warp?{offsets:Array.from({length:(x+1)*(y+1)},(_,i)=>[a*(Math.floor(i/(x+1))/y)**2,0])}:{angle:a}};
    });
    const value={id:id.value,kind:kind.value,targets:[],frame:m.localToRoot,pivot:m.center,axes,keys,...(warp?{grid:{bounds:m.bounds,cols:x,rows:y}}:{})};
    if(items().some(d=>d.id===value.id))throw Error('变形器 ID 已存在');
    await dispatch({op:'deformer.set',value:reparentDeformer([...items(),value],value.id,parent.value||null)});onSave(value.id);
  });
  const changeParent=button('更改变形器父级并保留静止坐标',async()=>{
    await dispatch({op:'deformer.reparent',id:current.id,parent:parent.value||null,keepWorld:true});onSave(current.id);
  });
  const attach=button('绑定当前 SVG 对象',async()=>{
    const target=selected();if(!target)throw Error('请先选中 SVG 对象');
    let d=current,warp=false;
    while(d){warp||=d.kind==='warp';d=items().find(p=>p.id===d.parent);}
    const mesh=warp?{bounds:measure(model(),target).bounds,cols:Math.max(current.grid?.cols??2,4),rows:Math.max(current.grid?.rows??2,4)}:{};
    await dispatch({op:'deformer.bind',id:current.id,target,...mesh});onSave(current.id);
  });
  const key=field('格点的参数坐标','input'),vertex=number('控制格点序号',0),dx=number('格点横向位移',0),dy=number('格点纵向位移',0);
  const edit=button('写入控制格点',async()=>{
    const at=JSON.parse(key.value),g=current.grid,count=(g.cols+1)*(g.rows+1),v=vertex.valueAsNumber;
    if(!Array.isArray(at)||!Number.isInteger(v)||v<0||v>=count)throw Error('格点或参数坐标无效');
    const before=current.keys.find(k=>k.at.join(',')===at.join(','))?.value??{},offsets=before.offsets?.map(p=>[...p])??Array.from({length:count},()=>[0,0]);
    offsets[v]=[dx.valueAsNumber,dy.valueAsNumber];await dispatch({op:'deformer.key',id:current.id,at,value:{...before,offsets}});onSave(current.id);
  });
  const left=number('左扩格数',0),right=number('右扩格数',0),top=number('上扩格数',1),bottom=number('下扩格数',0);
  const grow=button('扩展父格并保留各姿态',async()=>{
    await dispatch({op:'deformer.grow',id:current.id,left:left.valueAsNumber,right:right.valueAsNumber,top:top.valueAsNumber,bottom:bottom.valueAsNumber});
    onSave(current.id);
  });
  const mode=field('局部笔刷','select',[['move','按上方位移推拉'],['inflate','膨胀'],['smooth','平滑']]);
  const cx=number('笔心 X',0),cy=number('笔心 Y',0),radius=number('软选区半径',30),strength=number('笔刷强度',.5);
  const paint=button('应用到当前关键形',async()=>{
    await dispatch({op:'deformer.brush',id:current.id,at:JSON.parse(key.value),center:[cx.valueAsNumber,cy.valueAsNumber],
      radius:radius.valueAsNumber,strength:strength.valueAsNumber,mode:mode.value,delta:[dx.valueAsNumber,dy.valueAsNumber]});
    onSave(current.id);
  });
  const brush=mountWarpBrush(section,{model,key,mode,radius,strength,notify,dispatch,onSave,pause,observe,precision});
  let activeId;
  const refresh=(category,item,force=false)=>{
    section.hidden=category!=='deformer';current=item;
    if(section.hidden||!section.open)return;
    const token=JSON.stringify([model().revision,current?.id]);if(token===signature&&!force)return;signature=token;
    const list=items();let n=1;while(list.some(d=>d.id==='deformer-'+n))n++;
    id.value=item?.id??('deformer-'+n);kind.value=item?.kind??'rotation';
    parent.replaceChildren(new Option('SVG 根空间',''),...list.filter(d=>d!==item).map(d=>new Option(d.id,d.id)));parent.value=item?.parent??'';
    axis.replaceChildren(...Object.keys(model().rig.parameters).map(p=>new Option(p,p)));
    if(item){
      axis.value=item.axes[0].parameter;
      if(activeId!==item.id||!key.value)key.value=JSON.stringify(item.axes.map(a=>a.keys.at(-1)));
    }
    activeId=item?.id;brush(item);
    if(item?.grid){cols.value=item.grid.cols;rows.value=item.grid.rows;}
    create.disabled=Boolean(item);changeParent.disabled=attach.disabled=!item;grow.disabled=paint.disabled=edit.disabled=!item?.grid;
  };
  section.ontoggle=()=>{if(section.open)refresh('deformer',current,true);};return refresh;
}
