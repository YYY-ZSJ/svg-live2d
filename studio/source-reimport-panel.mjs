import {importSvgFile} from './import-browser.mjs';
import {sourceDiff,revisionCommand,meshCoverage} from './source-reimport.mjs';
import {layerMappings,conflictActions} from './reimport-mapping.mjs';

export function mountReimportPanel({host,model,preview,restore,dispatch,notify}){
  host.innerHTML=`<details><summary>更新分层 SVG · 保留绑定</summary>
    <label>新原稿<input type="file" accept=".svg"></label>
    <label>改名映射（每行 新 ID = 原 ID）<textarea rows="2"></textarea></label>
    <small>同一父组内拆开的相邻层可写「新甲, 新乙 = 原 ID」。按新稿绘制顺序重组。</small>
    <label>保留旧层（ID 逗号分隔）<input data-skip></label>
    <label>保留网格材料坐标 keepSpace（组 ID 逗号分隔）<input data-space></label>
    <label>接受类型、父层、坐标或拓扑变化（ID 逗号分隔）<input data-accept></label>
    <label>轮廓点映射 refs（可选）<input data-refs placeholder='{"leaf":[[1,"c1",2,"c2"]]}'></label>
    <small>按原绘片 ID 指定旧段号、旧角色、新段号和新角色。段号从 0 开始。确认沿用旧地址和局部位移时可接受同拓扑的改画。</small>
    <button data-preview>对比与试放</button><button data-restore>退出试放</button>
    <pre style="white-space:pre-wrap;max-height:14em;overflow:auto"></pre>
    <div data-conflicts hidden></div>
    <button data-apply disabled>应用整批更新</button></details>`;
  const get=s=>host.querySelector(s),list=k=>get(k).value.split(/[,，]/).map(v=>v.trim()).filter(Boolean);
  let draft,attempt=0;
  const reset=()=>{attempt++;draft=null;get('[data-apply]').disabled=true;get('[data-conflicts]').hidden=true;};
  const invalidate=()=>{
    if(draft)restore();
    reset();get('pre').textContent='';
  };
  host.oninput=e=>{if(!e.target.closest('[data-conflicts]'))invalidate();};
  const add=(key,id)=>{get(key).value=[...list(key),id].join(', ');};
  const conflictsUI=conflictActions(get('[data-conflicts]'),{
    append:line=>{get('textarea').value+='\n'+line;},
    keep:id=>add('[data-skip]',id),accept:id=>add('[data-accept]',id),
    review:()=>get('[data-preview]').click()
  });
  get('[data-restore]').onclick=()=>{restore();reset();};
  get('[data-preview]').onclick=async()=>{
    invalidate();
    const token=attempt;
    try{
      const file=get('input').files[0];if(!file)throw Error('请先选择新原稿');
      const generatedIds=[],{source}=await importSvgFile(file,generatedIds);
      if(token!==attempt)return;
      const cmd={...revisionCommand(model(),source,generatedIds),...layerMappings(get('textarea').value),
        skip:list('[data-skip]'),accept:list('[data-accept]'),keepSpace:list('[data-space]'),expectRevision:model().revision};
      const raw=get('[data-refs]').value.trim();
      if(raw)cmd.refs=JSON.parse(raw);
      const diff=sourceDiff(model(),cmd),{added,changed,automatic,conflicts,aligned,outlines=[]}=diff;
      conflictsUI(diff);
      const coverage=conflicts.length?[]:meshCoverage(model(),diff.svg);
      get('pre').textContent=['新增 '+added.length+'　'+added.join('、'),'变化 '+changed.length+'　'+changed.join('、'),
        '自动编号 '+automatic.length,
        ...aligned.map(id=>id+' · 已保留原网格坐标'),
        ...outlines.map(r=>r.id+' · 轮廓 '+r.parameters.join('、')+' · '+(r.mode==='accepted'?'沿用旧段号和局部位移':
          '调整 '+r.moved+' 个地址'+(r.space?'，已换算位移':''))),
        ...coverage.map(c=>c.target+' · '+c.reason+'，请检查运动画面'),
        ...conflicts.map(c=>'冲突　'+c.id+' · '+c.reason)].join('\n');
      if(!conflicts.length){preview(cmd);draft=cmd;get('[data-apply]').disabled=false;}
    }catch(e){if(token===attempt){get('pre').textContent=e.message;notify(e.message);}}
  };
  get('[data-apply]').onclick=async()=>{try{await dispatch(draft);reset();}catch(e){notify(e.message);}};
  return reset;
}

export function mountCornersPanel({host,model,preview,restore,dispatch,notify}){
  host.innerHTML=`<details><summary>关键形 · 从五个姿态合成四角</summary>
    <label>选取一个或多个 3 × 3 关键形<select multiple size="4"></select></label>
    <label><input type="checkbox">重算未锁定的自动格点，保留手修</label>
    <label>锁定角（坐标用逗号分隔，多组换行）<textarea rows="2"></textarea></label>
    <button data-preview>试放</button><button data-restore>还原</button><button data-apply>合成四角</button></details>`;
  const select=host.querySelector('select'),ids=()=>Array.from(select.selectedOptions,o=>o.value);
  function refresh(){
    const prior=ids(),forms=(model().rig.forms??[]).filter(f=>f.axes.length===2&&f.axes.every(a=>a.keys.length===3));
    select.replaceChildren(...forms.map(f=>new Option(f.target+' · '+f.id,f.id,false,prior.includes(f.id))));
  }
  host.firstChild.ontoggle=refresh;
  host.querySelector('[data-restore]').onclick=restore;
  for(const [key,run] of [['preview',preview],['apply',dispatch]])host.querySelector('[data-'+key+']').onclick=async()=>{
    try{
      const lock=host.querySelector('textarea').value.split(/\n/).filter(x=>x.trim()).map(p=>p.split(',').map(Number));
      await run({op:'form.corners',ids:ids(),refresh:host.querySelector('input').checked,lock});
    }catch(e){notify(e.message);}
  };
  return refresh;
}
