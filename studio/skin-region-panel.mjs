import {sourceFingerprint} from './source-identity.mjs';
import {mountMotionWindow} from './vision-anime-window.mjs';

export function addRegionSkinPanel(host,{model,selected,dispatch,preview,notify}){
  const panel=document.createElement('details');
  panel.innerHTML='<summary>同一绘片的独立局部运动</summary><label>源路径或叠绘组<input data-rs="target"></label><button data-rs="select">使用当前选择</button><label>外围骨骼<select data-rs="fixed"></select></label><label>局部骨骼<select data-rs="bone"></select></label><label>刚性范围（左 上 右 下）<input data-rs="box"></label><label>过渡宽度（SVG 单位）<input type="number" step="any" min="0" data-rs="margin"></label><button data-rs="add">加入局部范围</button><div data-rs="rows"></div><label>确认依据<input data-rs="note"></label><button data-rs="preview">预览局部蒙皮</button><button data-rs="apply">应用局部蒙皮</button><output data-rs="status"></output>';
  host.append(panel);
  const q=k=>panel.querySelector('[data-rs="'+k+'"]'),rows=q('rows');
  const frameLabel=document.createElement('label'),axis=document.createElement('input');
  frameLabel.append('范围参考轴（静止 SVG x₁ y₁ x₂ y₂，留空使用原画坐标）',axis);q('box').closest('label').before(frameLabel);
  q('box').closest('label').firstChild.textContent='刚性范围（参考系内的左 上 右 下）';
  const render=document.createElement('select'),mode=document.createElement('label');
  render.add(new Option('分段矢量路径','path'));render.add(new Option('原生 SVG 材质采样','sample'));
  mode.append('非线性绘制',render);q('preview').before(mode);
  const target=()=>q('target').value.trim(),skin=()=>model().rig.skins?.find(s=>s.target===target());
  const regions=[],board=mountMotionWindow(panel,{model,part:()=>target()&&({id:target(),bounds:model().structure?.parts?.find(p=>p.targets.includes(target()))?.bounds}),region:q('box')});
  const boardPanel=panel.lastElementChild;q('add').before(boardPanel);
  axis.oninput=()=>{boardPanel.hidden=Boolean(axis.value.trim());};
  let observed='',editingSkin=null;
  function list(){
    rows.replaceChildren();
    for(const [i,r] of regions.entries()){
      const label=document.createElement('label'),drop=document.createElement('button');
      label.append(r.bone+' · '+r.box.join(', ')+' · 过渡 '+r.margin+' ');drop.textContent='移除范围';
      drop.onclick=()=>{regions.splice(i,1);list();};label.append(drop);rows.append(label);
    }
    q('status').textContent=regions.length?'将生成 '+regions.length+' 处局部权重，可继续在蒙皮画布上编辑。':'先指定骨骼和范围。';
  }
  function load(){
    const m=model(),existing=skin(),recipe=existing?.regionBinding;
    observed=sourceFingerprint(m);editingSkin=existing;
    const bones=(m.rig.bones??[]).map(b=>b.id);
    for(const name of ['fixed','bone'])q(name).replaceChildren(...bones.map(id=>new Option(id,id)));
    if(recipe)q('fixed').value=recipe.fixedBone;
    render.value=existing?.render??'path';
    q('apply').textContent=recipe?'按范围重建并替换顶点权重':'应用局部蒙皮';
    if(bones.length>1)q('bone').value=bones.find(id=>id!==q('fixed').value);
    regions.splice(0,regions.length,...structuredClone(recipe?.regions??[]));q('note').value=recipe?.note??'';
    axis.value=recipe?.frame?.flat().join(' ')??'';axis.oninput();
    q('margin').placeholder='由刚性范围短边估计';q('box').value='';q('margin').value='';
    list();board();
    if(!bones.length)q('status').textContent='先在骨骼面板建立外围骨骼与局部骨骼。';
    else if(existing&&!recipe)q('status').textContent='此源件已有自定义蒙皮。另选源件或先解除原绑定。';
    else if(recipe?.sourceFingerprint&&recipe.sourceFingerprint!==observed)q('status').textContent='原画已经修改，请对照画面重新确认记录的范围。';
  }
  function command(){
    const old=skin();
    if(old!==editingSkin)throw Error('源件绑定已更新，请重新载入当前选择');
    if(old&&!old.regionBinding)throw Error('请先处理原有自定义蒙皮');
    const values=axis.value.trim()?axis.value.trim().split(/[\s,，]+/).map(Number):null;
    if(values&&(values.length!==4||!values.every(Number.isFinite)))throw Error('参考轴需要两处原画坐标');
    return {op:'skin.bindRegions',target:target(),id:old?.id??'regions-'+target(),fixedBone:q('fixed').value,
      regions,note:q('note').value,replace:Boolean(old),expectSourceFingerprint:observed,render:render.value,
      ...(values?{frame:[values.slice(0,2),values.slice(2)]}:{})};
  }
  panel.ontoggle=()=>{if(panel.open)load();};
  q('target').onchange=load;q('select').onclick=()=>{q('target').value=selected()??'';load();};
  q('add').onclick=()=>{
    const box=q('box').value.trim().split(/[\s,，]+/).map(Number);
    if(box.length!==4||!box.every(Number.isFinite)||box[0]>=box[2]||box[1]>=box[3]){notify('请拖选范围或填入左、上、右、下坐标');return;}
    const margin=q('margin').value?Number(q('margin').value):Math.min(box[2]-box[0],box[3]-box[1])/4;
    if(!q('bone').value||q('bone').value===q('fixed').value||!(margin>0)){notify('请选择不同的局部与外围骨骼并设置正的过渡宽度');return;}
    regions.push({bone:q('bone').value,box,margin});list();
  };
  q('preview').onclick=async()=>{try{await preview(command());}catch(e){notify(e.message);}};
  q('apply').onclick=async()=>{try{await dispatch(command());load();}catch(e){notify(e.message);}};
  return id=>{
    q('target').value=id;
    if(panel.open)load();else panel.open=true;
    panel.scrollIntoView({block:'nearest'});
  };
}
