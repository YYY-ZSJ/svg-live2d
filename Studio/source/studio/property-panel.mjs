import {authoredKey} from './value-curve.mjs';
import {projectionRest} from './bone-projection.mjs';
import {neutralTint} from './slot-tint.mjs';
import {deformationTarget,mixOffsets} from './deform-track.mjs';
import {channelsFor,constraintRest,heldConstraint} from './animated-constraints.mjs';
import {propertyChannels,targetsFor} from './property-tracks.mjs';
import {timelineOwner} from './motion-owner.mjs';
import {restBoneFrames} from './skeleton.mjs';
import {localValues} from './final-pose.mjs';

export function mountPropertyPanel({host,model,index,selected,dispatch,notify,exportPose}) {
  host.innerHTML='<details data-keywords="属性键 属性关键帧"><summary>骨、附件与绘序属性帧</summary><label>时间轴<select data-prop="clip"></select></label>'+
    '<label>已有轨道<select data-prop="track"></select></label><label>轨道 ID<input data-prop="id"></label>'+
    '<label>属性类型<select data-prop="kind" data-keywords="翻面 翻面投影 修形 Deform 最终姿态 世界矩阵"><option value="bone">骨骼</option><option value="projection">翻面投影（倍率可经过零，偏角为度）</option><option value="final">约束后骨姿态</option><option value="spring">独立 SVG 惯性偏移</option><option value="slot">插槽附件</option><option value="tint">插槽明暗色与透明度</option><option value="order">局部绘序</option><option value="deform">网格修形</option><option value="path">路径修形</option><option value="bounds">碰撞框修形</option><option value="constraint">约束</option></select></label>'+
    '<label>目标<select data-prop="target"></select></label><label>属性<select data-prop="channel"></select></label>'+
    '<label>已有键<select data-prop="key"></select></label><label>秒数<input data-prop="time" type="number" step="any" value="0"></label>'+
    '<button data-prop="clock">读取主轴当前时间</button><label>通道值<input data-prop="number" type="number" step="any"></label>'+
    '<fieldset data-prop="final"><legend>最终姿态</legend></fieldset>'+
    '<fieldset data-prop="mesh"><legend>网格局部位移</legend><label>顶点<select data-prop="vertex"></select></label>'+
    '<label>作用范围<select data-prop="influence"></select></label>'+
    '<div class="coord"><label>ΔX<input type="number" step="any" data-prop="dx"></label><label>ΔY<input type="number" step="any" data-prop="dy"></label></div>'+
    '<label>前后归零间隔（秒，0 关闭）<input type="number" min="0" step="any" value="0" data-prop="zero"></label></fieldset>'+
    '<label>附件<select data-prop="choice"></select></label><label>从后到前的对象 ID（逗号分隔，留空恢复源顺序）<input data-prop="order"></label>'+
    '<label>插值<select data-prop="curve"><option value="linear">线性</option><option value="step">保持</option><option value="inverseStep">立即跳至下一值</option><option value="smooth">缓动</option><option value="bezier">三次贝塞尔</option></select></label>'+
    '<label>贝塞尔 x₁, y₁, x₂, y₂<input data-prop="bezier" value=".42,0,.58,1"></label>'+
    '<button data-prop="write">写入属性帧</button> <button data-prop="removeKey">删除此帧</button> <button data-prop="remove">移除轨道</button>'+
    '<details><summary>从所选 SVG 分组建立局部绘序</summary><label>绘序规则 ID<input data-prop="rule"></label>'+
    '<label>参与排序的直接子对象 ID<input data-prop="members"></label><button data-prop="children">读取分组子对象</button> <button data-prop="createOrder">建立绘序规则</button></details></details>';
  const el=k=>host.querySelector('[data-prop="'+k+'"]'),pane=host.firstElementChild,val=k=>el(k).value.trim();
  const choose=(select,entries)=>{const before=select.value;select.replaceChildren(...entries.map(([id,label])=>new Option(label,id)));if(entries.some(([id])=>id===before))select.value=before;};
  const owner=()=>timelineOwner(model(),val('clip')).owner,rows=()=>owner().propertyTracks??[],track=()=>rows().find(r=>r.id===val('track'));
  const isSurface=kind=>propertyChannels[kind]?.includes('offsets');
  const collection=()=>{
    const kind=val('kind'),rows=targetsFor(model().rig,kind);
    return isSurface(kind)?rows.filter(r=>deformationTarget(kind,r)?.mesh):rows;
  };
  const target=()=>collection().find(r=>r.id===val('target'));
  function surfaceAt(time){
    const r=track();
    if(!Number.isFinite(time)||r?.kind!==val('kind')||r.target!==val('target'))return;
    return mixOffsets(null,r.keys,time,1,'override');
  }
  function vertexValues(){
    const i=Number(val('vertex')),p=surfaceAt(el('time').valueAsNumber)?.[i]??[0,0];
    const weights=deformationTarget(val('kind'),target())?.vertexWeights;
    const ids=Object.keys(weights?.[i]??{});
    const field=el('influence');
    choose(field,[['','整个顶点'],...ids.map(id=>[id,'分骨修正 · '+id])]);
    field.parentElement.hidden=!ids.length;
    const [x,y]=field.value?(p[2]?.[field.value]??[0,0]):p;
    el('dx').value=x;el('dy').value=y;
  }
  function showValues(){
    const kind=val('kind'),o=target(),t=el('key').value,record=track(),k=record?.keys.find(point=>String(point[0])===t);
    const numeric=['bone','projection','constraint','spring','tint'].includes(kind);
    el('final').hidden=kind!=='final';
    if(kind==='final'&&o){
      const world=val('channel')==='world';
      const values=k?.[1]??(world?restBoneFrames(model().rig.bones).world.get(o.id):localValues(o));
      const labels=world?['矩阵 a','矩阵 b','矩阵 c','矩阵 d','世界 X','世界 Y']:['局部 X','局部 Y','局部转角','局部缩放 X','局部缩放 Y','局部剪切'];
      el('final').replaceChildren(...labels.map((name,i)=>{
        const box=document.createElement('label'),control=document.createElement('input');
        control.type='number';control.step='any';control.value=values[i];box.append(name,control);return box;
      }));
    }
    el('time').value=k?.[0]??0;
    el('mesh').hidden=!isSurface(kind);
    if(isSurface(kind)){
      const mesh=deformationTarget(kind,o)?.mesh,derived=new Set(mesh?.refinements?.map(r=>r.vertex));
      choose(el('vertex'),(mesh?.vertices??[]).map(([x,y],i)=>[String(i),i+' · '+x.toFixed(1)+', '+y.toFixed(1)+
        (derived.has(i)?' · 插值点，写入后独立':'')]));
      vertexValues();
    }
    const discrete=['slot','order'].includes(kind)||kind==='constraint'&&heldConstraint(val('channel'));
    for(const option of el('curve').options)option.hidden=discrete&&!['step','inverseStep'].includes(option.value);
    for(const [name,visible] of [['number',numeric],['choice',kind==='slot'],['order',kind==='order']])el(name).parentElement.hidden=!visible;
    el('clock').disabled=Boolean(val('clip'));
    const channel=val('channel');if(kind==='bone')el('number').value=k?.[1]??o?.[channel]??(channel.startsWith('scale')?1:0);
    if(kind==='constraint'&&o)el('number').value=k?.[1]??constraintRest(o,channel);
    if(kind==='projection')el('number').value=k?.[1]??projectionRest[channel];
    if(kind==='tint')el('number').value=k?.[1]??o?.tint?.[channel]??neutralTint[channel];
    if(kind==='spring')el('number').value=k?.[1]??0;
    choose(el('choice'),[['','隐藏'],...Object.keys(o?.choices??{}).map(c=>[c,c])]);if(kind==='slot')el('choice').value=k?k[1]??'':o?.active??'';
    el('order').value=kind==='order'?(k?k[1]?.join(', ')??'':o?.targets?.join(', ')??''):'';
    el('curve').value=Array.isArray(k?.[2])?'bezier':k?.[2]??(discrete?'step':'linear');if(Array.isArray(k?.[2]))el('bezier').value=k[2].join(', ');
    el('bezier').parentElement.hidden=el('curve').parentElement.hidden||val('curve')!=='bezier';
  }
  function channels(){
    const options=val('kind')==='constraint'?channelsFor(target()):propertyChannels[val('kind')];
    choose(el('channel'),options.map(c=>[c,c]));
  }
  function targets(){
    choose(el('target'),collection().map(r=>[r.id,r.id]));channels();
  }
  function controls(){
    const r=track();el('id').value=r?.id??'';
    if(r)el('kind').value=r.kind;targets();
    if(r){el('target').value=r.target;channels();el('channel').value=r.channel;}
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
  action('clock',()=>{const t=exportPose?.().time;if(!Number.isFinite(t))throw Error('请先定位主时间轴');el('time').value=t;el('time').oninput();});
  el('time').oninput=()=>{if(isSurface(val('kind')))vertexValues();};
  action('write',async()=>{
    const cmd=where(),kind=val('kind'),at=el('time').valueAsNumber,channel=val('channel');
    const old=rows().find(r=>r.id===cmd.id),current=authoredKey(old?.keys,at,old?.timePrecision),time=current?.[0]??at;
    let value=['bone','projection','constraint','spring','tint'].includes(kind)?el('number').valueAsNumber:kind==='slot'?val('choice')||null:val('order')?ids('order'):null;
    if(kind==='final')value=[...el('final').querySelectorAll('input')].map(e=>e.valueAsNumber);
    const ease=val('curve')==='bezier'?val('bezier').split(',').map(Number):val('curve');
    const keys=(old?.keys??[]).filter(k=>k!==current);
    if(isSurface(kind)){
      if(!target())throw Error('请先绑定网格');
      const zero=()=>deformationTarget(kind,target()).mesh.vertices.map(()=>[0,0]),gap=el('zero').valueAsNumber;
      value=current?structuredClone(current[1]):surfaceAt(time)??zero();
      if(kind==='deform')cmd.vertex=Number(val('vertex'));
      const p=value[Number(val('vertex'))],id=val('influence'),d=[el('dx').valueAsNumber,el('dy').valueAsNumber];
      if(id)p[2]={...p[2],[id]:d};
      else [p[0],p[1]]=d;
      if(gap>0)for(const t of [time-gap,time+gap])if(!keys.some(k=>Math.abs(k[0]-t)<1e-9))keys.push([t,zero()]);
    }
    keys.push([time,value,ease]);keys.sort((a,b)=>a[0]-b[0]);
    await dispatch({op:'property-set',...cmd,value:{kind,target:val('target'),channel,keys}});refresh();el('track').value=cmd.id;controls();el('key').value=String(time);showValues();
  });
  action('removeKey',()=>dispatch({op:'property-key',...where(),time:el('time').valueAsNumber,remove:true}));
  action('remove',()=>dispatch({op:'property-remove',...where()}));
  pane.ontoggle=refresh;el('clip').onchange=list;el('track').onchange=controls;
  el('kind').onchange=()=>{targets();showValues();};el('vertex').onchange=el('influence').onchange=vertexValues;
  el('target').onchange=()=>{channels();showValues();};el('channel').onchange=el('key').onchange=showValues;
  el('curve').onchange=()=>{el('bezier').parentElement.hidden=val('curve')!=='bezier';};return refresh;
}
