import {mountLimbJointPanel} from './limb-joint-panel.mjs';
import {pinEvidence} from './limb-local-pin.mjs';
const segments={"upper-arm":"上臂",forearm:"前臂",thigh:"大腿",shin:"小腿"};
function label(name){
  const [side,...rest]=name.split('-');
  return (side==='left'?'人物左':'人物右')+(segments[rest.join('-')]??rest.join('-'));
}
const status={candidate:'整件可局部确认','weak-coverage':'同一归属的可见证据不足',
  'mixed-or-crossing':'多个肢体竞争同一绘片',insufficient:'缺少有效材料或关节'};

export function mountLimbPanel({host,model,selected,dispatch,preview,restore,notify,service}){
  host.innerHTML=`<details><summary>肢体归属与随骨绑定</summary>
  <label data-limb="termLabel"><input type="checkbox" data-limb="terminals">按整件可见轮廓复核袖口、手和鞋</label>
  <label data-limb="spanLabel"><input type="checkbox" data-limb="spans">检查局部观察点是否位于连接两端关节的同一可见绘片</label>
  <label data-limb="overlapLabel"><input type="checkbox" data-limb="overlap">去掉争议前件，复核显露绘片和前景材料的属侧</label>
  <button data-limb="measure">测量当前原画的肢体归属</button>
  <label>离线姿态与可见材料观测<input type="file" accept=".json" data-limb="file"></label>
  <div data-limb="joints"></div>
  <label>源绘片<select data-limb="target"></select></label><button data-limb="pick">选用画布上的绘片</button>
  <output data-limb="status"></output><output data-limb="local"></output><label>运动归属<select data-limb="segment"></select></label>
  <label>实际材料<select data-limb="kind"><option value="unknown">待判断</option><option value="skin">皮肤</option><option value="clothing">衣物</option><option value="accessory">饰品</option></select></label>
  <label>参考骨<select data-limb="bone"></select></label>
  <label><input type="checkbox" data-limb="override">已核对原画，选用其他肢体</label>
  <label>局部判断依据<input data-limb="note"></label>
  <button data-limb="preview">预览整件随骨</button> <button data-limb="cancel">退出预览</button> <button data-limb="apply">确认并绑定整件</button>
  <div data-limb="pinControls" hidden><label>仅绑定观察点<select data-limb="point"></select></label>
  <label>未绑定边界的参考骨<select data-limb="hold"></select></label>
  <button data-limb="pinPreview">预览局部随动</button> <button data-limb="pinApply">确认局部随动</button></div></details>`;
  const get=k=>host.querySelector('[data-limb="'+k+'"]');
  const local=mountLimbJointPanel(get('joints'),{model,dispatch,notify});
  const report=()=>model().structure?.limbOwnership;
  let replace={skin:null,curve:null};
  function display(){
    const r=report(),row=r?.parts.find(p=>p.target===get('target').value);
    get('status').textContent=row?[status[row.status],...row.candidates.slice(0,3).map(s=>label(s.segment)+' '+Math.round(100*s.share)+'%')].join(' · '):'请导入 limb_ownership.py 对本工程生成的观测';
    if(row?.terminalEvidence)get('status').textContent+=' · 整件末端复核新增 '+row.terminalEvidence.addedPixels+' 像素';
    const observations=(r?.local??[]).filter(p=>p.target===row?.target);
    get('local').textContent=observations.map(p=>p.xy.join(', ')+' · '+(p.selected?label(p.selected):status[p.status])+
      (p.overlapEvidence?' · 去层显露 '+p.overlapEvidence.behind:'')).join('　');
    const pins=observations.filter(p=>pinEvidence(p)?.materialFrame),oldPin=get('point').value;
    get('pinControls').hidden=!pins.length;
    get('point').replaceChildren(...pins.map(p=>new Option(p.xy.join(', ')+' · '+label(p.selected),JSON.stringify(p.xy))));
    if(pins.some(p=>JSON.stringify(p.xy)===oldPin))get('point').value=oldPin;
    get('segment').replaceChildren(new Option('请选择',''),...Object.keys(r?.axes??{}).map(x=>new Option(label(x),x)));
    get('segment').value=row?.selected??'';get('kind').value=row?.kind??'unknown';get('override').checked=false;
    replace={skin:model().rig.skins?.find(s=>s.target===row?.target)?.id??null,curve:model().rig.curves?.find(s=>s.target===row?.target)?.id??null};
    get('apply').disabled=!row;get('preview').disabled=!row;
  }
  function refresh(){
    const rows=report()?.parts??[],old=get('target').value;
    get('target').replaceChildren(...rows.map(r=>new Option(r.target+(r.selected?' · '+label(r.selected):''),r.target)));
    get('target').value=rows.some(r=>r.target===old)?old:(rows.find(r=>r.selected)?.target??rows[0]?.target??'');
    get('bone').replaceChildren(new Option('据所选关节点生成或复用',''),...(model().rig.bones??[]).map(b=>new Option(b.id,b.id)));display();
    get('hold').replaceChildren(new Option('原画静止参考',''),...(model().rig.bones??[]).map(b=>new Option(b.id,b.id)));
    local.refresh();
  }
  function pinCommand(){
    const cmd=command(),point=JSON.parse(get('point').value);
    delete cmd.segment;
    return {...cmd,pin:{point,...(get('hold').value?{holdBone:get('hold').value}:{})}};
  }
  function command(){
    return {op:'structure.bindLimb',target:get('target').value,segment:get('segment').value,kind:get('kind').value,
      ...(get('bone').value?{bone:get('bone').value}:{}),replace:{...replace},reviewAlternative:get('override').checked,note:get('note').value};
  }
  const run=fn=>async()=>{try{await fn();}catch(e){notify(e.message);}};
  get('measure').hidden=get('termLabel').hidden=get('spanLabel').hidden=get('overlapLabel').hidden=document.body.dataset.live!=='true';
  get('measure').onclick=run(async()=>{get('measure').disabled=true;
    try{await dispatch({op:'structure.limbImport',value:await service({op:'structure.limbMeasure',terminals:get('terminals').checked,
      localSpan:get('spans').checked,visibleOverlap:get('overlap').checked,points:local.queries()})});}
    finally{get('measure').disabled=false;}});
  get('file').onchange=run(async()=>{const f=get('file').files[0];if(f)await dispatch({op:'structure.limbImport',value:JSON.parse(await f.text())});get('file').value='';});
  get('pick').onclick=run(()=>{const id=selected();if(!report()?.parts.some(p=>p.target===id))throw Error('画布所选绘片没有可见材料记录');
    get('target').value=id;display();});
  get('target').onchange=display;get('preview').onclick=run(()=>preview(command()));get('cancel').onclick=run(restore);
  get('apply').onclick=run(()=>dispatch(command()));get('pinPreview').onclick=run(()=>preview(pinCommand()));
  get('pinApply').onclick=run(()=>dispatch(pinCommand()));refresh();return refresh;
}
