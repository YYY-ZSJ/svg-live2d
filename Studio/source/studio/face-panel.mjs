import {faceDefaults,faceParts,facePlan} from './face-forms.mjs';
import {measureSources} from './source-measure.mjs';
import {faceRows} from './face-parts-panel.mjs';
import {faceHandle} from './face-handle.mjs';
import {facePad} from './face-pad.mjs';
import {channelId} from './parameter-id.mjs';

const fields=`<details data-face="panel" data-keywords="脸部 头像 捏脸 转头 视差 眼睛 眉毛 前发 后发 五官模板"><summary>五官模板 · 分层转头</summary>
<label>绑定组 ID<input type="text" data-face="group" value="faceXY"></label>
<div class="coord"><label>左右参数<input type="text" data-face="yaw"></label>
<label>俯仰参数<input type="text" data-face="pitch"></label></div>
<div class="coord"><label>左右幅度 °<input type="number" step="1" min="-45" max="45" data-face="horizontal"></label>
<label>俯仰幅度 °<input type="number" step="1" min="-45" max="45" data-face="vertical"></label></div>
<label>转头中心 x, y<input type="text" data-face="origin" placeholder="按脸廓计算"></label>
<small>右、下为正。填负角度可反向。视差深度以半张脸宽为 1，向前为正。名称只用于建议，先核对部位。</small>
<div data-face="parts"></div>
<small>可将下颌指定到独立的脸部底色层。已有网格会沿用，否则生成 6 × 6 的控制笼。</small>
<label>补充图层<select data-face="source"></select></label>
<div class="coord"><select data-face="role" aria-label="加入部位"></select><button data-face="pick">取选中</button><button data-face="append">加入</button></div>
<button data-face="reload">重读原稿与绑定</button>
<fieldset class="rig-controls"><legend>五姿态与四角</legend>
<div class="face-pad" data-face="pad"></div>
<small>点格子或拖动试摆。将为新参数建立双向轴，手修和锁定格点会保留。</small>
<output data-face="report" role="status"></output>
<button data-face="preview">试摆</button><button data-face="cancel">还原</button>
<button data-face="apply" data-key>生成九宫格</button></fieldset>
<fieldset class="rig-controls" data-face="edit" hidden><legend>单格修正</legend>
<label>部件<select data-face="target"></select></label>
<div class="coord"><label>局部 X<input type="number" step="any" data-face="mx"></label>
<label>局部 Y<input type="number" step="any" data-face="my"></label>
<label>旋转 °<input type="number" step="any" data-face="angle"></label></div>
<label><input type="checkbox" data-face="handle">在舞台拖动部件，松手写入此格</label>
<button data-face="key">写入此格</button><button data-face="lock">锁定</button><button data-face="reset">此格恢复自动</button>
<small>修改轴向格会刷新未锁定的自动角。手修格自动保留。下颌顶点请在蒙皮控制笼中修改。</small>
</fieldset></details>`;

export function mountFacePanel({host,model,selected,preview,dispatch,notify,posePanel,restore,svg,observe}){
  host.innerHTML=fields;
  const get=id=>host.querySelector('[data-face="'+id+'"]'),read=k=>get(k).value.trim();
  const status=text=>get('report').textContent=text;
  const warn=e=>{status(e.message);notify(e.message);};
  const run=fn=>async(...args)=>{try{await fn(...args);}catch(e){warn(e);}};
  const click=(key,fn)=>get(key).onclick=run(fn);
  const pad=facePad(get('pad'),quick=>{try{sample(quick);}catch(e){warn(e);}});
  const handle=faceHandle({get,svg,warn,commit:()=>edit(false)});
  const rows=faceRows(get,changed,selected,run(id=>dispatch({op:'form.remove',id,expectRevision:revision})));
  get('role').append(...Object.entries(faceParts).map(([id,p])=>new Option(p.label,id)));
  let owner,revision,plan,draft,bound=[],dirty;
  function cancel(){handle.clear();draft?.cancel();draft=null;plan=null;}
  function changed(){
    cancel();dirty=true;get('edit').hidden=true;status('点选九宫格试摆，再生成。');
  }
  function settings(){
    const fields={};
    for(const k of ['yaw','pitch','group'])fields[k]=read(k);
    for(const k of ['horizontal','vertical'])fields[k]=get(k).valueAsNumber;
    if(read('origin'))fields.origin=read('origin').split(/[,，]/).map(v=>v.trim()?Number(v):NaN);
    return fields;
  }
  function load(){
    cancel();owner=model();revision=owner.revision;
    bound=(owner.rig.forms??[]).filter(f=>f.face?.group===read('group'));
    const head=bound.find(f=>f.face.role==='face'),params=owner.rig.parameters;
    for(const [i,k] of ['yaw','pitch'].entries())get(k).value=head?.axes[i]?.parameter??channelId(params,k)??k;
    for(const k of ['horizontal','vertical'])get(k).value=head?.face[k]??faceDefaults[k];
    get('origin').value=Array.isArray(head?.face.origin)?head.face.origin.join(', '):'';
    rows.populate(owner.source.svg,bound);
    const target=read('target');
    get('target').replaceChildren(...bound.map(f=>new Option(f.target,f.id,false,f.id===target)));
    dirty=!head||bound.some(f=>f.axes.length!==2||f.axes.some(a=>a.keys.length!==3));updateKey();
    status(head?'已绑定 '+bound.length+' 个部件':'请确认一个脸廓和所需的五官层。');
  }
  function result(reset){
    if(owner!==model()||owner.revision!==revision)throw Error('原工程已更新，请重读绑定');
    if(plan&&!reset)return plan;
    const list=rows.read();
    const next=facePlan(owner,list,measureSources(owner,list.map(p=>p.target)),settings(),reset);
    if(!reset)plan=next;
    return next;
  }
  function sample(quick=false){
    if(dirty&&!draft?.active())draft=preview(result().command);
    const source=draft?.active()?draft.model:owner;
    const axes=dirty?plan.axes:bound[0].axes,at=pad.point(axes,settings());
    posePanel(source,Object.fromEntries(axes.map((a,i)=>[a.parameter,at[i]])),quick);
    const count=dirty?plan.report.length:bound.length;
    const area=dirty?plan.report.find(r=>r.bound!==undefined)?.bound:null;
    const kept=dirty?plan.report.reduce((n,r)=>n+r.kept,0):bound.reduce((n,f)=>n+f.keys.filter(k=>k.locked||!k.generated).length,0);
    status((dirty?'试摆':'已绑定')+' · '+count+' 层 · '+kept+' 格保留 · '+at.map(n=>+n.toFixed(3)).join(', ')+
      (area?' · 下颌面积下界 '+(100*area).toFixed(1)+'%':''));
    updateKey();
  }
  function key(){
    const form=bound.find(f=>f.id===read('target'));
    if(!form||dirty||!pad.snapped)return;
    const at=pad.point(form.axes,settings()),item=form.keys.find(k=>k.at.join()===at.join());
    return {form,at,item};
  }
  function updateKey(){
    handle.clear();
    const current=key();get('edit').hidden=!current;
    if(!current)return;
    const {item}=current,{move=[0,0],angle=0}=item?.value??{};
    get('mx').value=move[0];get('my').value=move[1];get('angle').value=angle;
    get('lock').textContent=item?.locked?'解锁':'锁定';
    get('lock').disabled=!item?.generated;
    const locked=!!item?.locked;
    get('key').disabled=locked;
    get('reset').disabled=locked||!!item?.generated;
    get('handle').disabled=locked||!item||current.form.face.role==='jaw';
    const pose=observe()?.pose;
    if(get('handle').checked&&!get('handle').disabled&&current.form.axes.every((a,i)=>pose?.[a.parameter]===current.at[i])){
      try{handle.show(current,owner.rig,pose);}catch(e){warn(e);}
    }
  }
  async function edit(lock){
    const {form,at,item}=key(),id=form.id;
    const value={...item?.value,move:[get('mx').valueAsNumber,get('my').valueAsNumber],angle:get('angle').valueAsNumber};
    const commands=lock?[{op:'form.set',value:{...form,keys:form.keys.map(k=>k===item?{...k,locked:!k.locked}:k)}}]:
      [{op:'form.key',id,at,value},{op:'form.corners',id,refresh:true}];
    await dispatch({op:'batch',commands,expectRevision:revision});sample();
  }
  click('key',()=>edit(false));click('lock',()=>edit(true));
  click('reset',async()=>{
    const {form,at}=key();
    const {commands}=result({id:form.id,at}).command;
    const restore=commands.find(c=>c.op==='form.set'&&c.value.id===form.id);
    await dispatch({...restore,expectRevision:revision});sample();
  });
  click('pick',rows.pick);click('append',rows.append);click('reload',load);
  click('cancel',()=>{if(draft?.active())cancel();else restore();status('已回到工程姿态');});
  click('preview',()=>{changed();sample();});
  click('apply',async()=>{
    await dispatch(result().command);sample();
  });
  const choose=run(()=>sample());
  get('target').onchange=choose;
  get('handle').onchange=choose;
  for(const k of ['yaw','pitch','horizontal','vertical','origin'])get(k).oninput=changed;
  get('group').onchange=load;
  get('panel').ontoggle=()=>{if(get('panel').open)load();else cancel();};
  const refresh=()=>{if(get('panel').open&&(owner!==model()||revision!==model().revision))load();};
  refresh.observe=handle.clear;
  return refresh;
}
