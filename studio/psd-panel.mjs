import {readPsdLayers} from './psd-images.mjs';
import {psdPlan} from './psd-plan.mjs';
import {layerMappings} from './reimport-mapping.mjs';
import {blankProject} from './project-settings.mjs';
import {documentSession} from './model.mjs';

export function newPsdProject(name,doc){
  const model=blankProject(name.replace(/\.psd$/i,''),doc.width,doc.height);
  const {command,report}=psdPlan(model,doc);
  documentSession(model).dispatch(command);
  model.history={cursor:0,entries:[]};
  model.revision=0;
  model.source.name=name;
  return {model,report};
}

function summary({added,changed,kept,missing,warnings,paths,textures}){
  const rows=[['新增',added],['更新',changed],['保留',kept],['新稿缺失，仍保留',missing],['需复核',warnings]];
  const changes=rows.filter(([,list])=>list.length).map(([label,list])=>label+' '+list.length+'\n'+list.join('\n')).join('\n\n')||'没有变化';
  return '可编辑路径 '+paths.length+' · PNG 贴图 '+textures.length+'\n'+changes;
}

export function mountPsdPanel({host,model,load,preview,restore,dispatch,notify,decoder}){
  host.innerHTML=`<details open><summary>分层 PSD · 打开与更新</summary>
    <small>读取本地 RGB 8 位分层稿。单个闭合的纯色形状可编辑路径，像素层保留为 PNG 贴图。</small>
    <label>分层原稿<input type="file" accept=".psd"></label>
    <button data-open>作为新工程打开</button>
    <details><summary>本次更新范围</summary>
      <small>沿用原绑定与位置。PSD 内置编号不变时可直接改名。编号也有变化时请按下面的格式写映射。</small>
      <label>新编号 = 工程 ID<textarea rows="2" placeholder="psd-22 = psd-17"></textarea></label>
      <label>跳过这些工程 ID<input data-keep placeholder="psd-12, psd-15"></label>
      <label><input type="checkbox" data-geometry>采用新稿的轮廓、贴图位置和尺寸</label>
      <label><input type="checkbox" data-style>更新显隐、不透明度和合成方式</label>
      <label><input type="checkbox" data-order>同步同组层序</label>
    </details>
    <button data-preview>试放分层更新</button><button data-back>退出试放</button>
    <button data-apply disabled>应用分层更新</button>
    <pre style="white-space:pre-wrap;overflow:auto;max-height:18em" aria-label="PSD 图层报告"></pre>
    <details><summary>离线解码器与许可</summary><pre data-license style="white-space:pre-wrap;overflow:auto;max-height:14em"></pre></details>
  </details>`;
  const get=s=>host.querySelector(s),field=key=>get('[data-'+key+']'),output=get('pre');
  field('license').textContent=JSON.parse(document.getElementById('psd-licenses').textContent);
  let pending,attempt=0;
  function reset(){pending=null;field('apply').disabled=true;attempt++;}
  function cancel(){
    if(pending)restore();
    reset();output.textContent='';
  }
  host.oninput=cancel;field('back').onclick=cancel;
  async function read(fresh){
    cancel();
    const token=attempt;
    try{
      const file=get('input').files[0];if(!file)throw Error('请先选择 PSD');
      output.textContent='正在读取分层稿…';
      const doc=await readPsdLayers(file,decoder);
      if(attempt!==token)return;
      if(fresh){
        const {model,report}=newPsdProject(file.name,doc);
        load(model);
        output.textContent=summary(report);
        return;
      }
      const {remap,regroup}=layerMappings(get('textarea').value);
      if(Object.keys(regroup).length)throw Error('请先在 PSD 原稿里将多层编组');
      const keep=field('keep').value.split(/[,，]/).map(n=>n.trim()).filter(Boolean);
      const {command,report}=psdPlan(model(),doc,{remap,keep,geometry:field('geometry').checked,
        style:field('style').checked,order:field('order').checked});
      output.textContent=summary(report);
      if(command.commands.length){preview(command);pending=command;field('apply').disabled=false;}
    }catch(error){if(attempt===token){output.textContent=error.message;notify(error.message);}}
  }
  field('open').onclick=()=>read(true);
  field('preview').onclick=()=>read(false);
  field('apply').onclick=async()=>{
    try{await dispatch(pending);reset();notify('分层更新已应用，可整批撤销');}
    catch(error){output.textContent=error.message;notify(error.message);}
  };
  return reset;
}
