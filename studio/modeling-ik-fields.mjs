import {ikSwitches} from './animated-constraints.mjs';

function populate(el,options,value){
  el.replaceChildren(...options.map(([id,name])=>new Option(name??id,id)));
  if(options.some(([id])=>id===value))el.value=value;
}

export function ikFields(host){
  const panel=document.createElement('details');
  panel.dataset.ik='';
  panel.dataset.modelTool='constraint:ik';panel.dataset.keywords='反向运动学 双骨 IK 反解';
  panel.innerHTML=`<summary>在舞台上编辑 IK 目标</summary>
    <fieldset class="rig-controls"><label>IK 名称<input type="text" data-id></label>
    <div class="coord"><label>IK 起始骨<select data-first></select></label>
      <label>IK 子骨<select data-second></select></label></div>
    <label>IK 目标坐标系<select data-space></select></label>
    <label><input type="checkbox" data-others>显示其他骨骼</label>
    <label><input type="checkbox" data-keyed>在当前帧打键</label>
    <div class="coord"><label>目标 X<input data-x type="number" step="any"></label>
      <label>目标 Y<input data-y type="number" step="any"></label></div>
    <button data-pick aria-pressed="false">在舞台点选目标</button><button data-point>只记目标</button>
    <div class="coord"><label>约束混合<input data-mix type="number" min="0" max="1" step="any"></label>
      <label>弯曲方向<select data-bend><option value="1">正向</option><option value="-1">反向</option></select></label></div>
    <div data-ramp>
      <div class="coord"><label>过渡帧数<input data-frames type="number" min="1" step="1" value="6"></label>
        <button data-weight>只记权重</button></div>
      <button data-enter>接管至 1</button><button data-leave>释放至 0</button>
      <small data-clock></small>
    </div>
    <label>双骨求解方式<select data-solver><option value="joint">保留关节偏移</option><option value="axis">轴线对齐 · 二次软伸直</option></select></label>
    <small data-axial>拉伸或非等比时，腕关节沿首骨轴对齐。非等比或软伸直距离大于零时，末端保持在可达范围内。</small>
    <label>软伸直距离<input data-softness type="number" min="0" step="any"></label>
    <label><input type="checkbox" data-stretch>超出时拉伸</label>
    <label><input type="checkbox" data-compress>单骨压缩</label>
    <label><input type="checkbox" data-preserveVolume>保持面积</label>
    <label><input type="checkbox" data-uniform>等比缩放</label>
    <output aria-label="舞台 IK 标记"></output>
    <button data-try>试摆</button><button data-back>返回原姿态</button>
    <button data-save>保存 IK 约束</button><small data-note></small></fieldset>`;
  host.append(panel);
  const names=['id','first','second','space','others','keyed','x','y','bend','mix','softness','solver','axial',...ikSwitches,
    'pick','save','point','ramp','frames','weight','enter','leave','clock','try','back','note'];
  const f=Object.fromEntries(names.map(k=>[k,panel.querySelector('[data-'+k+']')]));
  f.output=panel.querySelector('output');
  return {panel,f};
}

export function chainChoices(f,bones,child,space){
  const base=f.first.value,byId=new Map(bones.map(b=>[b.id,b]));
  populate(f.second,[['','单骨'],...bones.filter(b=>b.parent===base).map(b=>[b.id])],child);
  const legal=bones.filter(b=>{for(let x=b;x;x=byId.get(x.parent))if(x.id===base)return false;return true;});
  populate(f.space,[['','SVG 根坐标'],...legal.map(b=>[b.id])],space);
}

export function loadChain(f,rig,c){
  const bones=rig.bones??[],ids=new Set(rig.constraints?.map(row=>row.id));
  let n=1;while(ids.has('ik-'+n))n++;
  f.id.value=c?.id??('ik-'+n);f.keyed.parentElement.hidden=!c;
  populate(f.first,bones.map(b=>[b.id]),c?.bones[0]??f.first.value);
  chainChoices(f,bones,c?.bones[1]??'',c?.targetBone??'');
  f.pick.disabled=f.try.disabled=f.save.disabled=!bones.length;
}

export function fieldMode(f,animated){
  const keyed=f.keyed.checked,two=!!f.second.value;
  for(const k of ['id','first','second','space'])f[k].disabled=keyed;
  f.ramp.hidden=f.point.hidden=!keyed;f.save.textContent=keyed?'记录当前 IK':'保存 IK 约束';
  f.bend.disabled=f.softness.disabled=!two;f.solver.disabled=keyed||!two;
  f.axial.hidden=!two||f.solver.value!=='axis';
  f.compress.disabled=two;f.uniform.disabled=f.preserveVolume.checked;
  f.note.textContent=keyed?'拖动只写目标 X、Y。记录当前 IK 会一起写入权重、方向和缩放选项。':
    animated?'此约束已有动画。当前修改静止设置，时间轴的键仍会覆盖它。':'拖动后保存静止设置。保存约束后可在当前帧打键。';
}

export function showPose(f,c,view){
  const [x,y,w,h]=view;
  [f.x.value,f.y.value]=c.target??(c.targetBone?[0,0]:[x+w/2,y+h/2]);
  f.solver.value=c.solver??'joint';
  f.mix.value=c.mix??1;f.bend.value=c.bend??1;f.softness.value=c.softness??0;
  for(const k of ikSwitches)f[k].checked=!!c[k];
}

export function readIk(f,active){
  const c={...active,id:f.id.value.trim(),type:'ik',bones:[f.first.value,f.second.value].filter(Boolean),
    target:[f.x.valueAsNumber,f.y.valueAsNumber],bend:Number(f.bend.value),mix:f.mix.valueAsNumber,
    softness:f.softness.valueAsNumber};
  for(const k of ikSwitches)c[k]=!f[k].disabled&&f[k].checked;
  if(c.bones.length===2&&f.solver.value==='axis')c.solver='axis';else delete c.solver;
  if(f.space.value)c.targetBone=f.space.value;else delete c.targetBone;
  return c;
}
