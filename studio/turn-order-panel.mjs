import {orderChoice} from './drawing-order.mjs';
import {drawable} from './modeling-check.mjs';
import {fullTurn} from './turn-forms.mjs';

export function turnOrderPanel(host,{model,index,dispatch,angle,parameter,show,run}){
  host.innerHTML=`<legend>前后遮挡</legend>
    <label>同级绘序组<select data-sort="parent"></select></label>
    <label>已存切换点<select data-sort="stops"></select></label>
    <label>从后向前<select data-sort="layers" size="5"></select></label>
    <button data-sort="down">往后放</button><button data-sort="up">往前放</button>
    <button data-sort="write" data-key>写入当前角度</button><button data-sort="delete">删除切换点</button>
    <small>只改变同一父组的同级图层。切换点保持到下一角度，时间轴的绘序键优先。</small>`;
  const get=k=>host.querySelector('[data-sort='+k+']');
  const parent=get('parent'),stops=get('stops'),list=get('layers');
  const rule=()=>model().rig.orders?.find(r=>r.parent===parent.value);
  const members=node=>node?.slice(2).filter(n=>Array.isArray(n)&&drawable.has(n[0])&&n[1].id).map(n=>n[1].id)??[];
  function rebuild(){
    const old=parent.value,rows=[...index()].filter(([,node])=>['svg','g'].includes(node[0])&&members(node).length>=2);
    const active=new Set((model().rig.orders??[]).filter(r=>r.stops).map(r=>r.parent));
    const ranked=rows.sort(([a],[b])=>Number(active.has(b))-Number(active.has(a)));
    parent.replaceChildren(...ranked.map(([id])=>new Option(id,id,false,id===old)));
    refresh();
  }
  function refresh(){
    const r=rule();
    stops.replaceChildren(new Option('当前角度',''),...(r?.stops??[]).map(s=>new Option(s.at+'°',s.at)));
    const p=model().rig.parameters[parameter()];
    const blocked=!parent.value||!fullTurn(p)||r?.range||r?.parameter&&r.parameter!==parameter();
    for(const f of [list,stops,...host.querySelectorAll('button')])f.disabled=!!blocked;
    host.querySelector('small').textContent=blocked?'请先绑定循环角度。已有其他参数或范围的绘序组需单独处理。':
      '切换点保持到下一角度。时间轴的绘序键优先。';
    read();
  }
  function read(){
    const r=rule(),v=angle();
    const rest=members(index().get(parent.value)).filter(id=>!r||r.targets.includes(id));
    const sequence=r?orderChoice(r,{[parameter()]:v},undefined,rest).requested:rest;
    const selected=list.value;
    list.replaceChildren(...sequence.map(id=>new Option(id,id,false,id===selected)));
    if(list.selectedIndex<0&&sequence.length)list.selectedIndex=0;
    stops.value=r?.stops?.some(s=>s.at===v)?String(v):'';
    get('delete').disabled=list.disabled||!stops.value;
  }
  function move(step){
    const i=list.selectedIndex,item=list.options[i],near=list.options[i+step];
    if(item&&near){
      if(step>0)near.after(item);else near.before(item);
      list.selectedIndex=i+step;item.scrollIntoView({block:'nearest'});
    }
  }
  async function save(remove){
    const at=angle(),old=rule();
    const targets=members(index().get(parent.value));
    const value=old?{...old}:{id:'turn-'+parent.value,parent:parent.value,targets};
    const steps=(value.stops??[]).filter(s=>s.at!==at);
    if(!old&&model().rig.orders?.some(r=>r.id===value.id))throw Error('绘序组 ID 冲突 '+value.id);
    if(!remove)steps.push({at,targets:Array.from(list.options,o=>o.value)});
    if(steps.length){
      value.parameter=parameter();value.stops=steps.sort((a,b)=>a.at-b.at);
    }else{
      delete value.stops;delete value.parameter;
    }
    await dispatch({op:'order.set',value});
    show(at);
  }
  parent.onchange=refresh;
  stops.onchange=run(()=>{if(stops.value)show(+stops.value);});
  get('up').onclick=()=>move(1);
  get('down').onclick=()=>move(-1);
  get('write').onclick=run(()=>save(false));
  get('delete').onclick=run(()=>save(true));
  return {read,rebuild};
}
