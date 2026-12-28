import {brushHits} from './skin-weights.mjs';
import {brushSamples,captureEdit} from './modeling-edit-pointer.mjs';

export function seamField(side,tool){
  return tool==='priority'?side+'Weights':tool==='influence'?side+'Influence':tool;
}

export function seamValues(mesh,ids,tool,values=[]){
  const vertices=tool==='influence'?mesh.vertices:ids.map(i=>mesh.vertices[i]);
  const initial={weights:1,minimums:0,priority:.5,influence:1}[tool];
  return {vertices,prior:vertices.map((_,i)=>values[i]??initial)};
}

export function paintSeam(vertices,prior,{path,radius,value,falloff,feather,pressures}){
  const next=[...prior];
  for(const [i,w] of brushHits(vertices,path,radius,falloff,{feather,pressures}))
    next[i]=+(prior[i]+(value-prior[i])*w).toFixed(4);
  return next;
}

export function seamBrush(host,input,notify,changed){
  const both=input('双向胶合','checkbox');
  const label=document.createElement('label'),tool=document.createElement('select');
  tool.setAttribute('aria-label','胶合笔刷');
  for(const [id,text] of [['select','选择边点'],['weights','贴合权重'],['minimums','松开时保留'],['priority','本侧主导权'],['influence','周围材料影响']])
    tool.add(new Option(text,id));
  label.append('胶合笔刷',tool);host.append(label);
  const radius=input('胶合笔半径','number'),level=input('胶合笔数值','number');
  radius.min='.01';radius.step='any';radius.value='10';level.min='0';level.max='1';level.step='.05';level.value='1';
  const help=document.createElement('small');
  help.textContent='先在两片网格上按相同顺序点选边，再用笔刷拖画。主导权越高，本侧移动越少。两侧相同则各移动一半。半径使用各自的材料单位。保存后可整次撤销。';
  host.append(help);
  const fields={};
  for(const [field,caption] of Object.entries({sourceWeights:'来源主导权',targetWeights:'跟随主导权',sourceInfluence:'来源周围影响',targetInfluence:'跟随周围影响',
    weights:'截点贴合权重，如 [1,0.5]',minimums:'松开时保留权重'}))fields[field]=input(caption,'text');
  const sourceRadius=input('来源材料影响半径','number');
  sourceRadius.step='any';sourceRadius.min='0';sourceRadius.placeholder='留空则使用共同半径';
  const refresh=[];
  function connect(view,side,geometry,draw){
    const key=()=>seamField(side,tool.value);
    refresh.push(draw);
    let stroke;
    function values(){
      const {mesh,ids}=geometry(),text=fields[key()].value.trim();
      return seamValues(mesh,ids,tool.value,text?JSON.parse(text):[]);
    }
    function paint(e){
      if(!stroke||stroke.id!==e.pointerId)return;
      const {prior,vertices,path}=stroke;
      if(!path.length)changed();
      for(const {point} of brushSamples(view,e))path.push(point);
      const next=paintSeam(vertices,prior,{path,radius:radius.valueAsNumber,value:level.valueAsNumber});
      fields[stroke.field].value=JSON.stringify(next);
      refresh.forEach(f=>f());
    }
    function cancel(){
      if(!stroke)return;
      fields[stroke.field].value=stroke.before;
      both.checked=stroke.both;
      stroke=null;refresh.forEach(f=>f());
    }
    view.style.touchAction='none';
    view.onpointerdown=e=>{
      if(tool.value==='select'||e.button||stroke)return;
      e.preventDefault();
      try{
        const {vertices,prior}=values();
        if(!vertices.length)throw Error('请先选取边点');
        if(!level.value||!level.validity.valid||!(radius.valueAsNumber>0))throw Error('请检查笔刷数值和半径');
        stroke={id:e.pointerId,vertices,prior,path:[],field:key(),before:fields[key()].value,both:both.checked,
          release:captureEdit(view,e,cancel)};
        if(tool.value==='priority'||tool.value==='influence')both.checked=true;
        paint(e);
      }catch(error){stroke?.release();cancel();notify(error.message);}
    };
    view.onpointermove=paint;
    view.onpointerup=e=>{if(stroke?.id===e.pointerId){paint(e);stroke.release();stroke=null;}};
    return ids=>{
      const result=new Map();
      if(tool.value==='select')return result;
      try{
        values().prior.forEach((v,i)=>result.set(tool.value==='influence'?i:ids[i],
          {color:'hsl('+(185-160*v)+' 68% 43%)',value:v}));
      }catch{/* 保留未写完的权重输入。 */}
      return result;
    };
  }
  tool.onchange=()=>refresh.forEach(f=>f());
  for(const field of Object.values(fields))field.oninput=tool.onchange;
  function load(item){
    both.checked=item?.mode==='both';sourceRadius.value=item?.sourceRadius??'';
    for(const [key,e] of Object.entries(fields))e.value=item?.[key]?JSON.stringify(item[key]):'';
  }
  function read(){
    const rule=both.checked?{mode:'both'}:{};
    if(both.checked&&sourceRadius.value)rule.sourceRadius=sourceRadius.valueAsNumber;
    for(const [key,e] of Object.entries(fields))if(e.value.trim()&&(both.checked||['weights','minimums','targetInfluence'].includes(key)))
      rule[key]=JSON.parse(e.value);
    return rule;
  }
  return {load,read,connect,selecting:()=>tool.value==='select'};
}
