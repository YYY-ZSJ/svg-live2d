import {projectView} from './projection-stack.mjs';

export function mountProjectionPanel({host,model,dispatch,notify}){
  const d=document.createElement('details');host.append(d);
  d.innerHTML='<summary>头身分层投影</summary><label>视角<select data-camera></select></label><label>视角 ID<input data-id></label><label>左右转动参数<select data-yaw></select></label><label>俯仰参数<select data-pitch></select></label><label>原稿原点 x, y<input data-origin></label><label>焦距<input data-focal type="number" min="0" step="any"></label><button data-save>保存视角</button><button data-remove>移除视角</button><label>绘图表面<select data-surface></select></label><label>从外到内的视角<select data-stack size="3"></select></label><button data-add>加入所选视角</button><button data-up>上移</button><button data-down>下移</button><button data-cut>移出</button><button data-bind>应用到表面</button>';
  const f=k=>d.querySelector('[data-'+k+']'),rig=()=>model().rig;
  const choices=(key,ids)=>{const old=f(key).value;f(key).replaceChildren(...ids.map(id=>new Option(id===projectView?'工程主视角':id,id)));if(ids.includes(old))f(key).value=old;};
  const surface=()=>rig().surfaces.find(s=>s.id===f('surface').value);
  const stack=()=>Array.from(f('stack').options,o=>o.value);
  function loadCamera(){
    const id=f('camera').value,r=id===projectView?rig().projection:rig().viewControls?.find(c=>c.id===id);
    f('id').value=id;f('remove').disabled=!r||id===projectView;
    if(!r)return;
    f('yaw').value=r.yaw;f('pitch').value=r.pitch;f('origin').value=r.origin.join(', ');f('focal').value=r.focal;
  }
  function readStack(){choices('stack',surface()?.views??(surface()?[projectView]:[]));}
  function refresh(){
    for(const n of ['yaw','pitch'])choices(n,Object.keys(rig().parameters));
    choices('camera',[...(rig().projection?[projectView]:[]),...(rig().viewControls??[]).map(c=>c.id)]);
    choices('surface',rig().surfaces.map(s=>s.id));loadCamera();readStack();
  }
  const action=(k,fn)=>{f(k).onclick=async()=>{try{await fn();}catch(e){notify(e.message);}};};
  f('camera').onchange=loadCamera;f('surface').onchange=readStack;
  action('save',async()=>{
    const id=f('id').value.trim(),origin=f('origin').value.trim().split(/[,，\s]+/).map(Number);
    const v={yaw:f('yaw').value,pitch:f('pitch').value,origin,focal:f('focal').valueAsNumber};
    const main=id===projectView;await dispatch({op:'binding.set',kind:main?'projection':'view',value:main?{...rig().projection,...v}:{id,...v}});
    f('camera').value=id;loadCamera();
  });
  action('remove',()=>dispatch({op:'binding.remove',kind:'view',id:f('id').value}));
  action('add',()=>{const id=f('camera').value,ids=stack();if(!id||ids.includes(id))throw Error('请选择尚未加入的视角');choices('stack',[...ids,id]);f('stack').value=id;});
  action('cut',()=>choices('stack',stack().filter(id=>id!==f('stack').value)));
  for(const [name,step] of [['up',-1],['down',1]])action(name,()=>{
    const ids=stack(),i=f('stack').selectedIndex,j=i+step;if(i<0||j<0||j>=ids.length)return;
    [ids[i],ids[j]]=[ids[j],ids[i]];choices('stack',ids);f('stack').selectedIndex=j;
  });
  action('bind',()=>{if(!surface())throw Error('请先创建绘图表面');return dispatch({op:'binding.set',kind:'surface',value:{...surface(),views:stack()}});});
  refresh();return refresh;
}
