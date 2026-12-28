import {measureModelingSource} from './source-measure.mjs';
import {faceCandidates} from './face-parts-panel.mjs';
import {turnPlan,fullTurn,newTurn,turnDefaults} from './turn-forms.mjs';
import {turnKeyPanel} from './turn-key-panel.mjs';
import {turnOrderPanel} from './turn-order-panel.mjs';

const markup=`<details data-turn="panel" data-keywords="360度 转面 侧脸 背面 旋转 前后关系 转头 深度 遮挡">
<summary>整圈转身与多段绘序</summary>
<fieldset class="rig-controls"><legend>朝向与试摆</legend>
<label>循环参数 ID<input data-turn="axis" value="turn"></label>
<div class="coord"><input type="range" step="any" data-turn="dial" aria-label="转身度数">
<input type="number" step="any" data-turn="angle" aria-label="当前朝向"></div>
<div data-turn="poses"></div>
<output data-turn="status" role="status"></output><button data-turn="cancel">还原试摆</button></fieldset>
<fieldset class="rig-controls"><legend>选择分层画稿</legend>
<label>源图层<select data-turn="layer"></select></label>
<button data-turn="pick">取选中图层</button></fieldset>
<fieldset class="rig-controls" data-turn="edit" hidden></fieldset>
<fieldset class="rig-controls" data-turn="bind"><legend>生成转身绑定</legend>
<div class="coord"><label>中心轴 X<input type="number" step="any" data-turn="origin"></label>
<label>向前深度<input type="number" step="any" data-turn="depth"></label></div>
<div class="coord"><label>原画朝向 °<input type="number" step="any" data-turn="reference"></label>
<label>侧面宽度比<input type="number" min=".01" max="1" step=".05" data-turn="edge"></label></div>
<div class="coord"><label>单侧显露 °<input type="number" min="1" max="180" data-turn="extent"></label>
<label>边缘淡变 °<input type="number" min="0" max="180" data-turn="fade"></label></div>
<small>0° 正面，90° 朝右，180° 背面，270° 朝左。背面和侧面需要各自的画稿。单侧显露 180° 时始终可见。</small>
<button data-turn="preview">预览绑定</button><button data-turn="apply" data-key>生成转身键</button>
<button data-turn="unbind">解除此层</button></fieldset>
<fieldset class="rig-controls" data-turn="sort"></fieldset></details>`;

export function mountTurnPanel({host,model,index,selected,dispatch,notify,preview,posePanel,restore,svg,observe}){
  host.innerHTML=markup;
  const get=k=>host.querySelector('[data-turn="'+k+'"]'),parameter=()=>get('axis').value.trim();
  const fields=['origin',...Object.keys(turnDefaults)],layer=get('layer');
  const angle=()=>get('angle').valueAsNumber;
  const status=text=>get('status').textContent=text;
  const run=fn=>async(...args)=>{try{await fn(...args);}catch(e){status(e.message);notify(e.message);}};
  const sort=turnOrderPanel(get('sort'),{model,index,dispatch,angle,parameter,show,run});
  const edit=turnKeyPanel(get('edit'),{model,svg,observe,dispatch,parameter,angle,layer,show,run,notify});
  let draft,owner,revision;
  const bound=()=>model().rig.forms?.find(f=>f.turn&&f.target===layer.value&&f.axes[0].parameter===parameter());
  function cancel(){
    draft?.cancel();draft=null;edit.clear();
  }
  function read(){
    cancel();
    const old=bound(),m=model(),spec=old?.turn??{...turnDefaults,origin:m.view[0]+m.view[2]/2};
    for(const field of fields)get(field).value=spec[field];
    get('unbind').disabled=!old;
    const manual=edit.load()&&!old;
    get('bind').hidden=manual;
    status(manual?'此层已有转身关键形，可直接手修。':old?'已绑定 '+old.target+' · '+old.keys.length+' 个格点':'为当前图层指定原画朝向和深度。');
  }
  function reload(){
    cancel();owner=model();revision=owner.revision;
    const axis=parameter(),p=owner.rig.parameters[axis],range=fullTurn(p)?p:newTurn();
    const value=Math.max(range.min,Math.min(range.max,Number.isFinite(angle())?angle():range.default));
    for(const k of ['angle','dial'])Object.assign(get(k),{min:range.min,max:range.max,value});
    const candidates=faceCandidates(owner.source.svg);
    const first=owner.rig.forms?.find(f=>f.turn&&f.axes[0].parameter===axis)?.target;
    const chosen=candidates.some(row=>row.target===layer.value)?layer.value:first??selected();
    layer.replaceChildren(...candidates.map(p=>new Option(p.label,p.target,false,p.target===chosen)));
    read();sort.rebuild();
  }
  function plan(){
    const settings=Object.fromEntries(fields.map(k=>[k,get(k).valueAsNumber]));
    return turnPlan(owner,layer.value,parameter(),measureModelingSource(owner,layer.value),settings);
  }
  function show(degrees,quick=false){
    const p=parameter(),spec=owner.rig.parameters[p]??newTurn();
    if(!fullTurn(spec))throw Error('请使用跨度 360° 的循环参数');
    if(!Number.isFinite(degrees)||degrees<spec.min||degrees>spec.max)throw Error('角度超出范围');
    get('dial').value=get('angle').value=degrees;
    if(!owner.rig.parameters[p]&&!draft?.active())draft=preview(plan().command);
    const live=draft?.active();
    posePanel(live?draft.model:owner,{[p]:degrees},quick);
    const count=((live?draft.model:owner).rig.forms??[]).filter(f=>f.axes.some(a=>a.parameter===p)).length;
    status((live?'预览 · ':'当前 · ')+(+degrees.toFixed(2))+'° · '+count+' 组关键形');
    if(!quick){sort.read();edit.update(!!live);}
  }
  for(const [name,deg] of [['正面',0],['朝右',90],['背面',180],['朝左',270]]){
    const b=document.createElement('button');b.textContent=name;
    b.onclick=run(()=>{const min=+get('dial').min;show(min+((deg-min)%360+360)%360);});get('poses').append(b);
  }
  get('dial').oninput=run(()=>show(get('dial').valueAsNumber,true));
  get('dial').onchange=run(()=>show(angle()));
  get('angle').onchange=run(()=>show(angle()));
  get('pick').onclick=run(()=>{
    const id=selected();
    if(!Array.from(layer.options,o=>o.value).includes(id))throw Error('请先选择可绘图层');
    layer.value=id;read();
  });
  get('preview').onclick=run(()=>{cancel();draft=preview(plan().command);show(angle());});
  get('cancel').onclick=run(()=>{if(draft?.active())cancel();else restore();edit.update();status('已还原工程姿态');});
  get('apply').onclick=run(async()=>{
    const next=plan();
    await dispatch(next.command);show(angle());
    status('已写入 '+next.value.keys.length+' 格 · 保留手修 '+next.kept+' 格');
  });
  get('unbind').onclick=run(async()=>{
    const f=bound();if(f)await dispatch({op:'form.remove',id:f.id});
  });
  for(const key of fields)get(key).oninput=()=>{if(draft?.active()){cancel();edit.update();}};
  layer.onchange=read;get('axis').onchange=reload;
  get('panel').ontoggle=()=>{if(get('panel').open)reload();else cancel();};
  const refresh=()=>{if(get('panel').open&&(model()!==owner||owner.revision!==revision))reload();};
  refresh.observe=edit.clear;
  return refresh;
}
