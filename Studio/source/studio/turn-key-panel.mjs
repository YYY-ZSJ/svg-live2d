import {measureModelingSource} from './source-measure.mjs';
import {editableTurn,turnKey,turnPlan} from './turn-forms.mjs';
import {faceHandle} from './face-handle.mjs';

const fields=[['mx','横移'],['my','纵移'],['sx','横向比例'],['sy','纵向比例'],['tilt','旋转 °'],['alpha','透明度']];
const input=([id,label])=>'<label>'+label+'<input type="number" step="any" data-tkey="'+id+'"></label>';

export function turnKeyPanel(host,{model,svg,observe,dispatch,parameter,angle,layer,show,run,notify}){
  host.innerHTML=`<legend>手修当前朝向</legend>
    <label>关键形<select data-tkey="form"></select></label>
    <label>转到已存键<select data-tkey="stops"></select></label>
    <div data-tkey="controls">
      ${[0,2,4].map(i=>'<div class="coord">'+fields.slice(i,i+2).map(input).join('')+'</div>').join('')}
      <label><input type="checkbox" data-tkey="visible">显示此层</label>
      <label><input type="checkbox" data-tkey="handle">在画面上拖动中心</label>
      <button data-tkey="write" data-key>写入手修</button>
    </div>
    <button data-tkey="lock">锁定此键</button>
    <button data-tkey="reset">恢复生成值</button>
    <output data-tkey="report" role="status"></output>`;
  const get=k=>host.querySelector('[data-tkey="'+k+'"]');
  const select=get('form'),stops=get('stops'),note=text=>get('report').textContent=text;
  const handle=faceHandle({get,svg,commit,warn:e=>{note(e.message);notify(e.message);},label:'拖动当前朝向'});
  let key,revision;
  function load(){
    const m=model(),axis=parameter(),chosen=select.value;
    const rows=(m.rig.forms??[]).filter(f=>f.target===layer.value&&editableTurn(f,axis,m.rig.parameters[axis]));
    select.replaceChildren(...rows.map(f=>new Option(f.id,f.id,false,f.id===chosen)));
    select.closest('label').hidden=rows.length<=1;
    revision=m.revision;
    update();
    return rows.length>0;
  }
  function position(form,n){
    const options=form.keys.toSorted((a,b)=>a.at[0]-b.at[0]).map(k=>{
      const label=k.at[0]+'°'+(k.locked?' · 锁定':k.generated?' · 生成':' · 手修');
      return new Option(label,k.at[0],false,k.at[0]===n);
    });
    if(!form.keys.some(k=>k.at[0]===n))options.unshift(new Option('待插入 '+n+'°','',false,true));
    stops.replaceChildren(...options);
  }
  function update(preview=false){
    handle.clear();key=null;
    const m=model(),form=m.rig.forms?.find(f=>f.id===select.value);
    host.hidden=!form||preview;
    if(host.hidden)return;
    const n=angle();
    position(form,n);
    get('controls').hidden=get('lock').hidden=get('reset').hidden=true;
    try{key=turnKey(form,n);}catch(e){note(e.message);return;}
    const {move=[0,0],scale=[1,1],angle:tilt=0,opacity=1,visible=true}=key.item.value;
    const values=[...move,...scale,tilt,opacity];
    for(const [i,[id]] of fields.entries())get(id).value=values[i];
    get('visible').checked=visible;
    get('write').textContent=key.insert?'插入此朝向':'写入手修';
    get('controls').hidden=key.locked;
    get('lock').hidden=key.insert;
    get('lock').textContent=key.locked?'解锁此键':'锁定此键';
    get('reset').hidden=!form.turn||!key.manual||key.locked;
    if(key.locked){note('当前键或循环接点已锁定');return;}
    note(key.seam?'同步首尾两键，撤销时一并还原。':key.insert?'沿用此处插值和网格，写入后新增一个键。':'重算绑定会保留手修。');
    const pose=observe()?.pose;
    if(get('handle').checked&&pose?.[parameter()]===n){
      const rig=m.rig,forms=rig.forms.map(f=>f===form?key.form:f);
      try{handle.show(key,{...rig,forms},pose);}catch(e){note(e.message);}
    }
  }
  async function commit(){
    const n=angle();
    if(!key||key.item.at[0]!==n||key.original.target!==layer.value||key.original.axes[0].parameter!==parameter())
      throw Error('请重新选择朝向和图层');
    const values=fields.map(([id])=>get(id).valueAsNumber);
    const [x,y,sx,sy,tilt,opacity]=values;
    if(!values.every(Number.isFinite)||opacity<0||opacity>1)throw Error('请填入有效数值，透明度为 0 到 1');
    const value={...key.item.value,move:[x,y],scale:[sx,sy],angle:tilt,opacity,visible:get('visible').checked};
    await dispatch({...key.change(value),expectRevision:revision});
    show(n);
  }
  get('write').onclick=run(commit);
  get('lock').onclick=run(async()=>{
    await dispatch({...key.toggleLock(),expectRevision:revision});
    show(angle());
  });
  get('reset').onclick=run(async()=>{
    const f=key.original,m=model(),n=angle();
    if(m.revision!==revision||key.locked||!f.turn)throw Error('请重新选择未锁定的转身绑定');
    const plan=turnPlan(m,f.target,parameter(),measureModelingSource(m,f.target),f.turn,n);
    await dispatch(plan.command);show(n);
  });
  select.onchange=get('handle').onchange=run(()=>show(angle()));
  stops.onchange=run(()=>{if(stops.value!=='')show(+stops.value);});
  return {load,update,clear:handle.clear};
}
