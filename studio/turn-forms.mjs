import {at,around,invert,mul,rad,smooth} from './geometry.mjs';
import {formValue} from './form-projection.mjs';
import {buildKeyform} from './keyforms.mjs';
import {validParamId} from './parameter-id.mjs';

// Eight intervals per octant bound horizontal chord error to 0.13% of radius.
const revolution=360,segments=64;
const sameAngle=(a,b)=>a===b||Math.abs(a-b)===revolution;
const wrap=a=>((a%revolution)+revolution)%revolution;
export const fullTurn=p=>p?.repeat&&p.max-p.min===revolution;
export const newTurn=()=>({min:0,max:revolution,default:0,repeat:true,label:'转身',unit:'°'});
export const turnDefaults={reference:0,extent:90,fade:15,edge:.25,depth:0};

function check({origin,depth,reference,extent,fade,edge}){
  if(![origin,depth,reference,extent,fade,edge].every(Number.isFinite))throw Error('请填写转身轴心、深度与角度');
  if(!(extent>0&&extent<=180&&fade>=0&&fade<=extent&&(extent===180||fade>0)))
    throw Error('单侧显露范围需在 0 到 180° 之间，淡变宽度须为正且不超出范围');
  if(!(edge>0&&edge<=1))throw Error('侧向宽度比例须大于 0 且不超过 1');
}

function stations({min,max},{reference,extent,fade},kept){
  const list=new Set(Array.from({length:segments+1},(_,i)=>min+i*revolution/segments));
  for(const {at} of kept)list.add(at[0]);
  const add=x=>list.add(min+wrap(x-min));
  add(reference);
  if(extent<180)for(const sign of [-1,1]){
    for(let i=0;i<=4;i++)add(reference+sign*(extent-i*fade/4));
  }
  if([...list].some(v=>v<min||v>max))throw Error('手修键超出了新角度范围');
  return [...list].sort((a,b)=>a-b);
}

function projection(local,pivot,spec){
  const center=at(local,pivot),inverse=invert(local),radiusX=center[0]-spec.origin;
  return value=>{
    const delta=wrap(value-spec.reference+180)-180;
    const a=rad(delta),c=Math.cos(a),s=Math.sin(a);
    const plane=around(center,Math.hypot(c,s*spec.edge),0,0,1);
    plane[4]+=radiusX*(c-1)+spec.depth*s;
    const result=formValue(mul(inverse,mul(plane,local)),pivot);
    if(result.scale.some(v=>v<=0))throw Error('原图层的斜切过大，请在外层建立单独的转身组');
    if(spec.extent<180)result.opacity=smooth((spec.extent-Math.abs(delta))/spec.fade);
    return result;
  };
}

// This is an authoring operation. Playback needs only the ordinary form keys.
export function turnPlan(model,target,parameter,measurement,settings={},resetAt){
  if(!validParamId(parameter))throw Error('请填写有效的角度参数 ID');
  if(!target||!measurement)throw Error('请选择需要转身的图层');
  const forms=model.rig.forms??[],commands=[];
  const existing=model.rig.parameters[parameter],p=existing??newTurn();
  if(!fullTurn(p))throw Error('现有转身参数必须循环且跨度为 360°，也可以填入新 ID');
  if(!existing)commands.push({op:'param.set',id:parameter,value:p});
  const old=forms.find(f=>f.turn&&f.target===target&&f.axes[0].parameter===parameter);
  if(old&&(old.axes.length!==1||old.axes[0].influence||old.arc))throw Error('原转身格点已有额外轴或影响区间，请单独处理');
  if(forms.some(f=>f!==old&&(f.target===target||measurement.ancestors.includes(f.target))&&
    f.axes.some(a=>a.parameter===parameter)))throw Error('当前图层或父级已有同轴形状，避免重复转身');
  const id=old?.id??parameter+'-'+target;
  if(!old&&forms.some(f=>f.id===id))throw Error('关键形 ID 重复 '+id);
  const turn={...turnDefaults,origin:model.view[0]+model.view[2]/2,...settings};
  check(turn);
  const pivot=old?.pivot??measurement.center;
  const sample=projection(measurement.localToRoot,pivot,turn);
  const kept=old?.keys.filter(k=>k.locked||!k.generated&&!sameAngle(k.at[0],resetAt))??[];
  const manual=new Map(kept.map(key=>[key.at[0],key]));
  const first=manual.get(p.min),last=manual.get(p.max);
  if(first&&last&&JSON.stringify(first.value)!==JSON.stringify(last.value))
    throw Error('首尾手修形状不一致，请先对齐循环接点');
  const values=stations(p,turn,kept);
  const keys=values.map(n=>{
    const saved=manual.get(n);
    if(saved)return saved;
    const seam=n===p.min?last:n===p.max?first:null;
    return {at:[n],value:seam?structuredClone(seam.value):sample(n),generated:true};
  });
  const value={...old,id,target,axes:[{parameter,keys:values,repeat:true}],pivot,turn,keys};
  commands.push({op:'form.set',value});
  return {command:{op:'batch',commands,expectRevision:model.revision},value,kept:kept.length};
}

export function editableTurn(f,parameter,p){
  const [axis]=f.axes;
  return fullTurn(p)&&f.axes.length===1&&!f.arc&&!axis.influence&&axis.parameter===parameter&&
    axis.repeat&&axis.keys[0]===p.min&&axis.keys.at(-1)===p.max;
}

function interpolatedKey(f,angle){
  const {move,scale,angle:rotate,opacity,offsets,visibility}=buildKeyform(f)({[f.axes[0].parameter]:angle});
  // A boolean key cannot encode a fractional step without moving the visibility cut.
  if(visibility>0&&visibility<1)throw Error('此处跨过显隐切点，请调整两侧原键或改用透明度');
  const value={move,scale,angle:rotate,opacity};
  if(offsets.length)value.offsets=offsets;
  if(!visibility)value.visible=false;
  return {at:[angle],value};
}

// A virtual key lets the stage resolve the real local transform before committing a drag.
export function turnKey(form,angle){
  const axis=form.axes[0],low=axis.keys[0],high=axis.keys.at(-1);
  if(!Number.isFinite(angle)||angle<low||angle>high)throw Error('角度超出范围');
  const current=form.keys.find(k=>k.at[0]===angle);
  const item=current??interpolatedKey(form,angle);
  const seam=angle===low||angle===high;
  const affected=k=>sameAngle(k.at[0],angle);
  const locked=form.keys.some(k=>affected(k)&&k.locked);
  const manual=form.keys.some(k=>affected(k)&&!k.generated);
  function toggleLock(){
    if(!current)throw Error('请先写入朝向');
    const keys=form.keys.map(k=>affected(k)?{...k,locked:!locked}:k);
    return {op:'form.set',value:{...form,keys}};
  }
  let virtual=form;
  if(!current){
    const keys=axis.keys.includes(angle)?axis.keys:[...axis.keys,angle].sort((a,b)=>a-b);
    virtual={...form,axes:[{...axis,keys}],keys:[...form.keys,item]};
  }
  function change(value){
    if(locked)throw Error('当前朝向或循环接点已锁定');
    const items=virtual.keys.filter(k=>!affected(k));
    for(const degree of seam?[low,high]:[angle])items.push({at:[degree],value:structuredClone(value)});
    const keys=items.sort((a,b)=>a.at[0]-b.at[0]);
    return {op:'form.set',value:{...virtual,keys}};
  }
  return {form:virtual,original:form,item,insert:!current,seam,locked,manual,toggleLock,change};
}
