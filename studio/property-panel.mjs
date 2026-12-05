import {propertyChannels} from './property-tracks.mjs';
import {timelineOwner} from './motion-owner.mjs';

export function mountPropertyPanel({host,model,index,selected,dispatch,notify,exportPose}) {
  host.innerHTML='<details><summary>骨、附件与绘序属性帧</summary><label>时间轴<select data-prop="clip"></select></label>'+
    '<label>已有轨道<select data-prop="track"></select></label><label>轨道 ID<input data-prop="id"></label>'+
    '<label>类型<select data-prop="kind"><option value="bone">骨骼</option><option value="slot">插槽附件</option><option value="order">局部绘序</option></select></label>'+
    '<label>目标<select data-prop="target"></select></label><label>属性<select data-prop="channel"></select></label>'+
    '<label>已有键<select data-prop="key"></select></label><label>秒数<input data-prop="time" type="number" step="any" value="0"></label>'+
    '<button data-prop="clock">读取主轴当前时间</button><label>骨局部值<input data-prop="number" type="number" step="any"></label>'+
    '<label>附件<select data-prop="choice"></select></label><label>从后到前的对象 ID（逗号分隔，留空恢复源顺序）<input data-prop="order"></label>'+
    '<label>插值<select data-prop="curve"><option value="linear">线性</option><option value="step">保持</option><option value="smooth">缓动</option><option value="bezier">三次贝塞尔</option></select></label>'+
    '<label>贝塞尔 x₁, y₁, x₂, y₂<input data-prop="bezier" value=".42,0,.58,1"></label>'+
    '<button data-prop="write">写入属性帧</button> <button data-prop="removeKey">删除此帧</button> <button data-prop="remove">移除轨道</button>'+
    '<details><summary>从所选 SVG 分组建立局部绘序</summary><label>绘序规则 ID<input data-prop="rule"></label>'+
    '<label>参与排序的直接子对象 ID<input data-prop="members"></label><button data-prop="children">读取分组子对象</button> <button data-prop="createOrder">建立绘序规则</button></details></details>';
  const el=k=>host.querySelector('[data-prop="'+k+'"]'),pane=host.firstElementChild,val=k=>el(k).value.trim();
  const choose=(select,entries)=>{const before=select.value;select.replaceChildren(...entries.map(([id,label])=>new Option(label,id)));if(entries.some(([id])=>id===before))select.value=before;};
  const owner=()=>timelineOwner(model(),val('clip')).owner,rows=()=>owner().propertyTracks??[],track=()=>rows().find(r=>r.id===val('track'));
  const collection=()=>model().rig[{bone:'bones',slot:'slots',order:'orders'}[val('kind')]]??[],target=()=>collection().find(r=>r.id===val('target'));
  function showValues(){
    const kind=val('kind'),o=target(),t=el('key').value,record=track(),k=record?.keys.find(point=>String(point[0])===t);
    for(const [name,visible] of [['number',kind==='bone'],['curve',kind==='bone'],['choice',kind==='slot'],['order',kind==='order']])el(name).parentElement.hidden=!visible;
    el('clock').disabled=Boolean(val('clip'));el('time').value=k?.[0]??0;
    const channel=val('channel');if(kind==='bone')el('number').value=k?.[1]??o?.[channel]??(channel.startsWith('scale')?1:0);
    choose(el('choice'),[['','隐藏'],...Object.keys(o?.choices??{}).map(c=>[c,c])]);if(kind==='slot')el('choice').value=k?k[1]??'':o?.active??'';
    el('order').value=kind==='order'?(k?k[1]?.join(', ')??'':o?.targets?.join(', ')??''):'';
    el('curve').value=Array.isArray(k?.[2])?'bezier':k?.[2]??'linear';if(Array.isArray(k?.[2]))el('bezier').value=k[2].join(', ');
    el('bezier').parentElement.hidden=kind!=='bone'||val('curve')!=='bezier';
  }
  function targets(){
    choose(el('target'),collection().map(r=>[r.id,r.id]));choose(el('channel'),propertyChannels[val('kind')].map(c=>[c,c]));
  }
  function controls(){
    const r=track();el('id').value=r?.id??'';
    if(r)el('kind').value=r.kind;targets();
    if(r){el('target').value=r.target;el('channel').value=r.channel;}
    choose(el('key'),[['','新键'],...(r?.keys??[]).map(k=>[String(k[0]),k[0]+' s'])]);showValues();
  }
  function list(){choose(el('track'),[['','新轨道'],...rows().map(r=>[r.id,r.target+' · '+r.channel])]);controls();}
  function refresh(){
    if(!pane.open)return;
    choose(el('clip'),[['','主时间轴'],...(model().animation.clips??[]).map(c=>[c.id,c.label??c.id])]);list();
  }
  const action=(button,fn)=>el(button).onclick=async()=>{try{await fn();}catch(e){notify(e.message);}};
  const where=()=>({clip:val('clip')||undefined,id:val('id')});
  const ids=k=>val(k).split(',').map(id=>id.trim()).filter(Boolean);
  const ready=()=>{const n=index().get(selected());if(!n||!['g','svg'].includes(n[0]))throw Error('请选择 SVG 分组');return n;};
  action('children',()=>el('members').value=ready().slice(2).filter(Array.isArray).map(n=>n[1].id).filter(Boolean).join(', '));
  action('createOrder',async()=>{const group=ready(),id=val('rule');await dispatch({op:'order.set',value:{id,parent:group[1].id,targets:ids('members')}});
    refresh();el('kind').value='order';targets();el('target').value=id;showValues();});
  action('clock',()=>{const t=exportPose?.().time;if(!Number.isFinite(t))throw Error('请先定位主时间轴');el('time').value=t;});
  action('write',async()=>{
    const cmd=where(),kind=val('kind'),time=el('time').valueAsNumber,channel=val('channel');
    const value=kind==='bone'?el('number').valueAsNumber:kind==='slot'?val('choice')||null:val('order')?ids('order'):null;
    const ease=val('curve')==='bezier'?val('bezier').split(',').map(Number):val('curve');
    const key=kind==='bone'?[time,value,ease]:[time,value],old=rows().find(r=>r.id===cmd.id);
    const keys=[...(old?.keys??[]).filter(k=>k[0]!==time),key].sort((a,b)=>a[0]-b[0]);
    await dispatch({op:'property-set',...cmd,value:{kind,target:val('target'),channel,keys}});refresh();el('track').value=cmd.id;controls();el('key').value=String(time);showValues();
  });
  action('removeKey',()=>dispatch({op:'property-key',...where(),time:el('time').valueAsNumber,remove:true}));
  action('remove',()=>dispatch({op:'property-remove',...where()}));
  pane.ontoggle=refresh;el('clip').onchange=list;el('track').onchange=controls;
  el('kind').onchange=()=>{targets();showValues();};el('target').onchange=el('channel').onchange=el('key').onchange=showValues;
  el('curve').onchange=()=>{el('bezier').parentElement.hidden=val('curve')!=='bezier';};return refresh;
}
