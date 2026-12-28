import {findOutline,outlineKey} from './outline-edit.mjs';
import {buildKeyform} from './keyforms.mjs';
import {pathSegments,pointsOf} from './path-data.mjs';
import {validParamId} from './parameter-id.mjs';
import {readSelection} from './workspace-selection.mjs';

const newAxis={min:0,max:1,default:0};

export function mountOutlinePanel({host,model,index,preview,posePanel,dispatch,notify},before){
  const panel=document.createElement('details'),parent=before.parentElement;
  panel.dataset.keywords='轮廓键 轮廓关键形 路径控制柄 位移';
  panel.innerHTML=`<summary>轮廓键</summary><output data-point></output>
    <div data-fields>
      <small>上方小图单击选点，拖动只填相对原稿的位移。收起后恢复原稿编辑。</small>
      <div class="coord"><label>轮廓参数<select data-axis></select></label>
        <label>参数值<input type="number" step="any" data-at></label></div>
      <label>新参数 ID<input type="text" data-name placeholder="例如 lidRise"></label>
      <small data-range></small>
      <div class="coord"><label>局部 ΔX<input type="number" step="any" data-dx></label>
        <label>局部 ΔY<input type="number" step="any" data-dy></label></div>
      <button data-preview>试摆</button><button data-save>写入轮廓键</button><button data-reset>取消</button>
    </div>`;
  before.before(panel);
  const q=name=>panel.querySelector('[data-'+name+']');
  const axis=q('axis'),at=q('at'),name=q('name'),dx=q('dx'),dy=q('dy');
  const active=()=>panel.open&&parent.open&&host.open;
  let point,draft;
  function cancel(){draft?.cancel();draft=null;}
  function selection(){
    const {ids,point:i,clipInstance}=readSelection(model(),index());
    const id=ids[0],node=index().get(id);
    if(ids.length!==1||clipInstance||node?.[0]!=='path')return;
    const d=node[1].d??'',p=pointsOf(d)[i];
    if(p)return {owner:model(),id,d,i,...p};
  }
  function readKey(reset){
    if(!point||!active())return;
    const {rig}=model(),id=axis.value;
    const form=id?findOutline(rig,point.id,id):undefined;
    const p=id?rig.parameters[id]:newAxis;
    const rest=p.default??Math.max(p.min,Math.min(0,p.max));
    name.parentElement.hidden=!!id;
    at.min=p.min;at.max=p.max;
    const i=form?form.refs.findIndex(([s,r])=>s===point.segment&&r===point.role):-1;
    if(reset){
      const keyed=form?.keys.findLast(k=>k.value.offsets[i]?.some(n=>n!==0))??form?.keys.at(-1);
      at.value=keyed?.at[0]??(rest===p.max?p.min:p.max);
    }
    const n=at.valueAsNumber,keys=form?form.keys.map(k=>k.at[0]):[];
    const offsets=i>=0&&Number.isFinite(n)?buildKeyform(form)({[id]:n}).offsets:[];
    [dx.value,dy.value]=offsets[i]??[0,0];
    q('range').textContent=p.min+' 至 '+p.max+' · 原位 '+rest+
      (keys.length?' · 已写 '+keys.slice(0,6).join('、')+(keys.length>6?'…':''):'');
  }
  function refresh(){
    if(!active()&&!point&&!draft)return;
    cancel();
    if(!active()){point=undefined;name.value='';dx.value=dy.value='0';return;}
    const previous=point;
    point=selection();
    q('fields').hidden=!point;
    q('point').textContent=point?point.id+' · 点 '+point.i+' · 第 '+point.segment+' 段 '+point.role:'请选择单条源路径上的端点或控制柄';
    if(!point)return;
    const {rig}=model(),chosen=axis.value;
    const bound=rig.outlines?.find(f=>f.target===point.id&&f.axes.length===1)?.axes[0].parameter;
    const keep=previous?.owner===point.owner&&previous.id===point.id&&
      (chosen?Object.hasOwn(rig.parameters,chosen):!bound||!!name.value);
    axis.replaceChildren(new Option('新参数 0–1',''),...Object.keys(rig.parameters).map(id=>new Option(id,id)));
    axis.value=keep?chosen:bound??(Object.hasOwn(rig.parameters,chosen)?chosen:'');
    readKey(!keep);
  }
  function plan(){
    const current=selection();
    if(!active()||!current||current.owner!==point?.owner||current.id!==point.id||current.i!==point.i||current.d!==point.d)
      throw Error('所选控制点已变化，请重新选择');
    const parameter=axis.value||name.value.trim(),n=at.valueAsNumber,by=[dx.valueAsNumber,dy.valueAsNumber];
    if(!by.every(Number.isFinite))throw Error('请填写两个局部位移');
    const m=model(),commands=[];
    let rig=m.rig;
    if(!axis.value){
      if(!validParamId(parameter))throw Error('请填写有效的新参数 ID');
      if(Object.hasOwn(rig.parameters,parameter))throw Error('参数已存在，请从列表选择');
      commands.push({op:'param.set',id:parameter,value:newAxis});
      rig={...rig,parameters:{...rig.parameters,[parameter]:newAxis}};
    }
    const edits=[{ref:[point.segment,point.role],by}];
    commands.push(outlineKey(rig,point.id,pathSegments(point.d),edits,{parameter,at:n}));
    return {command:{op:'batch',commands,expectRevision:m.revision},parameter,n};
  }
  async function apply(save){
    try{
      cancel();
      const {command,parameter,n}=plan();
      if(!save){
        draft=preview(command);
        posePanel(draft.model,{[parameter]:n});
        return;
      }
      const {id,i}=point;
      await dispatch(command);
      if(active()&&point?.id===id&&point.i===i){axis.value=parameter;name.value='';at.value=n;readKey(false);}
      notify('已写入轮廓键 · '+parameter+' = '+n);
    }catch(error){cancel();notify(error.message);}
  }
  function move(edit,revision){
    if(!active()||revision!==model().revision||edit.id!==point?.id||edit.segment!==point.segment||edit.role!==point.role)
      throw Error('控制点已变化，请重新拖动');
    cancel();
    dx.value=edit.x-point.x;dy.value=edit.y-point.y;
    notify('已填入局部位移，可试摆或写入轮廓键');
  }
  panel.ontoggle=refresh;
  host.addEventListener('toggle',()=>{if(!host.open)refresh();});
  panel.oninput=cancel;
  axis.onchange=()=>readKey(true);
  at.onchange=()=>readKey(false);
  q('preview').onclick=()=>apply(false);
  q('save').onclick=()=>apply(true);
  q('reset').onclick=()=>{cancel();readKey(false);};
  return {active,refresh,move};
}
