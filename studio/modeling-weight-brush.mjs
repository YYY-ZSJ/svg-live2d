import {brushHits,lockedAt,normalizedWeights,vertexWeights} from './skin-weights.mjs';
import {element} from './svg-dom.mjs';

const tag=(kind,text)=>{const e=document.createElement(kind);if(text)e.textContent=text;return e;};
function field(host,title,control){const label=tag('label',title);label.append(control);host.append(label);return control;}
function number(host,title,value,min,max){
  const e=field(host,title,tag('input'));e.type='number';e.step='any';e.min=min;if(max!=null)e.max=max;
  e.value=value;e.style.width='5em';return e;
}

export function mountWeightBrush(host,{current,bone,chosen,dispatch,notify,redraw}) {
  const bar=tag('fieldset');bar.append(tag('legend','网格权重笔刷'));host.append(bar);
  const mode=field(bar,'画布工具',tag('select'));
  for(const [id,label] of [['move','移动顶点'],['set','绘制目标权重'],['add','增加权重'],['subtract','减少权重'],['lock','圈选并锁定'],['unlock','圈选并解锁']])
    mode.add(new Option(label,id));
  const amount=number(bar,'笔刷权重',.5,0,1),strength=number(bar,'笔刷力度',1,0,1),radius=number(bar,'笔刷半径（源坐标）',10,0);
  const fade=field(bar,'笔刷衰减',tag('select'));fade.add(new Option('线性','linear'));fade.add(new Option('均匀','constant'));
  const scope=field(bar,'权重锁范围',tag('select'));scope.add(new Option('当前顶点','vertex'));scope.add(new Option('整张网格','all'));
  const lock=tag('button','锁定骨权重'),unlock=tag('button','解锁骨权重'),status=tag('output');
  status.setAttribute('aria-label','当前权重锁');bar.append(lock,unlock,status);
  mode.onchange=redraw;scope.onchange=redraw;
  for(const [button,value] of [[lock,true],[unlock,false]])button.onclick=async()=>{
    try {await dispatch({op:'skin.lock',id:current().id,bone:bone(),locked:value,...(scope.value==='vertex'?{vertices:[chosen()]}:{})});redraw();}
    catch(e){notify(e.message);}
  };
  function refresh(item){
    const held=item.mesh.vertices.filter((_,i)=>lockedAt(item,bone(),i)).length;
    status.textContent=`已锁 ${held}/${item.mesh.vertices.length} 个顶点，当前顶点${lockedAt(item,bone(),chosen())?'已锁':'可调'}`;
  }
  function mount(root,overlay,matrix,item){
    const id=bone(),handles=overlay.querySelectorAll('circle[data-handle]');
    handles.forEach(circle=>{
      const i=Number(circle.dataset.handle),w=normalizedWeights(vertexWeights(item,i))[id]??0;
      circle.setAttribute('fill',`rgb(${Math.round(30+225*w)} ${Math.round(116+56*w)} ${Math.round(168-124*w)})`);
      if(lockedAt(item,id,i)){circle.setAttribute('stroke','#462234');circle.setAttribute('stroke-dasharray','2 1');}
    });
    if(mode.value==='move')return;
    const layer=element('g',{transform:'matrix('+matrix.join(' ')+')','pointer-events':'none'});
    const cursor=element('circle',{r:radius.valueAsNumber,fill:'#ed960424',stroke:'#6c482b','vector-effect':'non-scaling-stroke',visibility:'hidden'});
    const trail=element('polyline',{fill:'none',stroke:'#ae6626','stroke-width':2,'vector-effect':'non-scaling-stroke'});layer.append(trail,cursor);overlay.append(layer);
    let stroke=null,pointer=null;root.style.cursor='crosshair';
    const source=e=>{const p=new DOMPoint(e.clientX,e.clientY).matrixTransform(layer.getScreenCTM().inverse());return [p.x,p.y];};
    const record=p=>{if(!stroke.length||p.some((v,i)=>v!==stroke.at(-1)[i]))stroke.push(p);trail.setAttribute('points',stroke.map(q=>q.join(',')).join(' '));};
    const move=e=>{
      if(pointer!==null&&e.pointerId!==pointer)return;
      const p=source(e);cursor.setAttribute('cx',p[0]);cursor.setAttribute('cy',p[1]);cursor.setAttribute('r',radius.valueAsNumber);
      cursor.setAttribute('visibility','visible');if(stroke)record(p);
    };
    root.addEventListener('pointermove',move);
    root.addEventListener('pointerleave',()=>{if(!stroke)cursor.setAttribute('visibility','hidden');});
    root.addEventListener('pointerdown',e=>{
      if(e.button||stroke)return;e.preventDefault();e.stopImmediatePropagation();pointer=e.pointerId;root.setPointerCapture(pointer);stroke=[];move(e);
    },true);
    const finish=async e=>{
      if(!stroke||pointer!==e.pointerId)return;
      const path=stroke;
      if(e.type==='pointerup')record(source(e));stroke=null;pointer=null;trail.removeAttribute('points');
      if(e.type!=='pointerup')return;
      try{
        const base={id:item.id,bone:id,radius:radius.valueAsNumber,path};
        if(mode.value==='lock'||mode.value==='unlock'){
          const vertices=brushHits(item.mesh.vertices,path,base.radius).map(([i])=>i);
          if(!vertices.length)throw Error('笔迹没有覆盖网格顶点');
          await dispatch({op:'skin.lock',id:item.id,bone:id,vertices,locked:mode.value==='lock'});
        }else await dispatch({op:'skin.brush',...base,mode:mode.value,falloff:fade.value,weight:amount.valueAsNumber,strength:strength.valueAsNumber});
        redraw();
      }catch(error){notify(error.message);}
    };
    root.addEventListener('pointerup',finish);root.addEventListener('pointercancel',finish);
  }
  return {mount,refresh};
}

export function mountAutoWeightOptions(host){
  const group=tag('details'),summary=tag('summary','自动权重的候选骨与范围');group.append(summary);host.append(group);
  const bones=field(group,'自动权重候选骨（不选使用全部）',tag('select'));bones.multiple=true;bones.size=3;
  const limit=number(group,'每顶点最大骨数',4,1),falloff=number(group,'骨距衰减指数',2,0);
  return {
    refresh(visible,list){
      group.hidden=!visible;if(!visible)return;
      const selected=new Set([...bones.selectedOptions].map(o=>o.value));
      bones.replaceChildren(...list.map(b=>new Option(b.id,b.id,false,selected.has(b.id))));
    },
    read(){const ids=[...bones.selectedOptions].map(o=>o.value);return {influences:limit.valueAsNumber,falloff:falloff.valueAsNumber,...(ids.length?{bones:ids}:{})};}
  };
}
