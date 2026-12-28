import {mountStrokeReview} from './modeling-weight-review.mjs';
import {lockedAt} from './skin-weights.mjs';
export {brushCommands} from './weight-stroke.mjs';
import {mountWeightStroke} from './modeling-weight-pointer.mjs';

const tag=(kind,text)=>{const e=document.createElement(kind);if(text)e.textContent=text;return e;};
function field(host,title,control){const label=tag('label',title);label.append(control);host.append(label);return control;}
function number(host,title,value,min,max){
  const e=field(host,title,tag('input'));e.type='number';e.step='any';e.min=min;if(max!=null)e.max=max;
  e.value=value;e.style.width='5em';return e;
}

export function mountWeightBrush(host,{model,current,bone,chosen,dispatch,notify,redraw,frameRate}) {
  const bar=tag('fieldset');bar.append(tag('legend','网格权重笔刷'));host.append(bar);
  bar.dataset.keywords='权重画笔 刷权重';
  const mode=field(bar,'画布工具',tag('select'));mode.dataset.keywords='绘制目标权重 增加权重 减少权重 平滑当前骨';
  for(const [id,label] of [['move','移动顶点'],['set','绘制目标权重'],['add','增加权重'],['subtract','减少权重'],['smooth','平滑当前骨'],['prune','删低于笔刷权重的影响'],['lock','圈选并锁定'],['unlock','圈选并解锁']])
    mode.add(new Option(label,id));
  const amount=number(bar,'笔刷权重',.5,0,1),strength=number(bar,'笔刷力度',1,0,1),radius=number(bar,'笔刷半径（源坐标）',10,0);
  const extra=field(bar,'同步笔刷到蒙皮 ID（逗号分隔）',tag('input'));
  const fade=field(bar,'笔刷衰减',tag('select'));fade.add(new Option('线性','linear'));fade.add(new Option('均匀','constant'));
  const feather=number(bar,'柔边比例',1,0,1);
  feather.title='0 表示硬边，1 表示从笔心开始衰减';feather.step='.05';
  fade.onchange=()=>{feather.disabled=fade.value==='constant';};
  const pen=field(bar,'触控笔压控制力度',tag('input'));pen.type='checkbox';pen.checked=true;
  const pins=field(bar,'保护防翻固定点与接缝',tag('input'));pins.type='checkbox';pins.checked=true;
  const trial=mountStrokeReview(bar,{model,dispatch,notify,redraw,current,bone,frameRate});
  const ids=()=>extra.value.split(/[,，\s]+/).filter(Boolean);
  const list=tag('details'),choices=tag('div');
  list.append(tag('summary','勾选同步网格'),choices);bar.append(list);
  function include(item){
    if(!list.open)return;
    const selected=new Set(ids());choices.replaceChildren();
    for(const skin of model().rig.skins)if(skin.mesh&&skin.id!==item.id){
      const box=field(choices,skin.id+' · '+skin.target,tag('input'));box.type='checkbox';box.checked=selected.has(skin.id);
      box.onchange=()=>{
        if(box.checked)selected.add(skin.id);else selected.delete(skin.id);
        extra.value=[...selected].join(', ');
      };
    }
    if(!choices.childElementCount)choices.textContent='没有其他已绑定网格';
  }
  list.ontoggle=extra.oninput=()=>{if(current()?.mesh)include(current());};
  const scope=field(bar,'权重锁范围',tag('select'));scope.add(new Option('当前顶点','vertex'));scope.add(new Option('整张网格','all'));
  const lock=tag('button','锁定骨权重'),unlock=tag('button','解锁骨权重'),status=tag('output');
  status.setAttribute('aria-label','当前权重锁');bar.append(lock,unlock,status);
  mode.onchange=redraw;scope.onchange=redraw;
  for(const [button,value] of [[lock,true],[unlock,false]])button.onclick=async()=>{
    try {await dispatch({op:'skin.lock',id:current().id,bone:bone(),locked:value,...(scope.value==='vertex'?{vertices:[chosen()]}:{})});redraw();}
    catch(e){notify(e.message);}
  };
  function refresh(item){
    include(item);
    const held=item.mesh.vertices.filter((_,i)=>lockedAt(item,bone(),i)).length;
    status.textContent=`已锁 ${held}/${item.mesh.vertices.length} 个顶点，当前顶点${lockedAt(item,bone(),chosen())?'已锁':'可调'}`;
  }
  function mount(root,overlay,matrix,item){
    const id=bone();
    mountWeightStroke(root,overlay,matrix,item,id,{model,dispatch,notify,redraw,radius,review:trial.review,active:mode.value!=='move',
      preferences(){
        const options={id:item.id,bone:id,radius:radius.valueAsNumber,path:[],expectRevision:model().revision};
        const cmd=['lock','unlock'].includes(mode.value)
          ?{op:'skin.lock',...options,locked:mode.value==='lock'}
          :{op:'skin.brush',...options,mode:mode.value,keepPins:pins.checked,falloff:fade.value,feather:feather.valueAsNumber,
            weight:amount.valueAsNumber,strength:strength.valueAsNumber};
        return {cmd,ids:ids(),pen:pen.checked};
      }
    });
  }
  return {mount,refresh,clear:trial.clear,observe:trial.observe};
}

export function mountAutoWeightOptions(host){
  const group=tag('details'),summary=tag('summary','自动权重的候选骨与范围');
  group.dataset.modelTool='skin';
  group.append(summary);host.append(group);
  const contour=field(group,'新蒙皮按透明轮廓建网',tag('input'));contour.type='checkbox';
  const density=number(group,'轮廓长边格数',8,2,24);density.step=1;
  const refine=field(group,'关节附近加密',tag('input'));refine.type='checkbox';refine.checked=true;
  const bones=field(group,'自动权重候选骨（不选使用全部）',tag('select'));bones.multiple=true;bones.size=3;
  const limit=number(group,'每顶点最大骨数',4,1),falloff=number(group,'骨距衰减指数',2,0);
  return {
    refresh(visible,list){
      group.hidden=!visible;if(!visible)return;
      const selected=new Set([...bones.selectedOptions].map(o=>o.value));
      bones.replaceChildren(...list.map(b=>new Option(b.id,b.id,false,selected.has(b.id))));
    },
    outline(){return contour.checked?{density:density.valueAsNumber,refine:refine.checked}:null;},
    read(){const ids=[...bones.selectedOptions].map(o=>o.value);return {influences:limit.valueAsNumber,falloff:falloff.valueAsNumber,...(ids.length?{bones:ids}:{})};}
  };
}
