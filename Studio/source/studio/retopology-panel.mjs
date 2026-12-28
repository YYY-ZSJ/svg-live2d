import {regularCage} from './keyforms.mjs';
import {alphaCage} from './alpha-cage.mjs';
import {cageBounds} from './skin-extend.mjs';
import {planRetopology} from './skin-retopology.mjs';
import {reviewRetopology} from './retopology-motion.mjs';
import {showRetopology} from './weight-comparison.mjs';

function describe(r){
  const notes=[r.id+'　'+r.oldCount+' → '+r.count+' 个顶点，旧点中有 '+r.uncovered+' 个落在新网格外',
    '新点外投 '+r.projected+' 个，最远 '+r.maxProjection.toFixed(4)+'，回采位移最大偏差 '+r.maxOffsetError.toFixed(4),
    '回采骨权重最大偏差 '+r.maxWeightError.toFixed(5)+'，关键形 '+(r.forms.join('、')||'无')];
  if(r.refined!=null)notes.push('保形加密新增 '+r.refined+' 个插值点。独立修形、焊接和防翻可能影响结果，请对照动作。');
  for(const t of r.tracks)notes.push((t.clip??'主轴')+' / '+t.id+'　'+t.keys+' 键');
  return notes.join('\n');
}

export function mountRetopology(host,{model,index,dispatch,preview,restore,notify,measure,frameRate}){
  const box=document.createElement('details');
  box.innerHTML=`<summary>换网格并迁移已有动画</summary>
    <label>新网格来源<select name="source"><option value="grid">原范围内重新分格</option>
      <option value="alpha">按透明轮廓和关节建网</option><option value="custom">粘贴材料网格</option></select></label>
    <label>重建列数或轮廓长边格数<input name="cols" type="number" value="8" min="1" max="32"></label>
    <label>重建行数<input name="rows" type="number" value="4" min="1" max="32"></label>
    <label hidden>网格 JSON<textarea name="custom" rows="4" placeholder='{"vertices":[],"triangles":[]}'></textarea></label>
    <label><input name="preserve" type="checkbox">保形加密，保留原边和新边的交点</label>
    <small>适用于相同材料范围。保留旧点和运动插值，顶点数可能多于指定格数。</small>
    <label>最大外投距离<input name="distance" type="number" value="0" min="0" step="any"></label>
    <label>回采位移误差上限<input name="error" type="number" min="0" step="any" placeholder="留空仅报告"></label>
    <small>按静止材料坐标迁移。误差取原顶点上每个关键形和变形键的位移回采值，单位为局部坐标。检查网格边缘和运动时的形状后再应用。</small>
    <button data-preview>预览换网格</button><button data-back>返回原网格</button>
    <output aria-label="迁移结果" style="white-space:pre-line;display:block"></output>
    <button disabled data-motion>对照主轴动作</button>
    <small>逐帧比较共同材料上的几何位置，包括网格边交点。隐藏面计入位移，透明纹理与画面遮挡需另查。可点返回原网格取消。</small>
    <div role="status" aria-label="迁移动作检查" style="white-space:pre-line;overflow-wrap:anywhere"></div>
    <button disabled data-apply>应用网格迁移</button>`;
  host.append(box);
  const el=s=>box.querySelector(s),field=name=>el('[name="'+name+'"]');
  const apply=el('[data-apply]'),report=el('output'),source=field('source');
  const review=el('[data-motion]'),output=el('[role=status]');
  let skin,pending,draft,ids,version=0;
  function reset(back=false){
    version++;apply.disabled=review.disabled=true;report.textContent='';output.replaceChildren();
    if(back&&pending&&(!draft?.active||draft.active()))restore();
    pending=draft=ids=null;
  }
  box.oninput=()=>{
    reset(true);
    field('cols').parentNode.hidden=source.value==='custom';
    field('rows').parentNode.hidden=source.value!=='grid';
    field('custom').parentNode.hidden=source.value!=='custom';
    field('cols').min=source.value==='alpha'?2:1;
    field('cols').max=source.value==='alpha'?24:32;
  };
  async function createMesh(m){
    if(source.value==='custom')return JSON.parse(field('custom').value);
    const cols=field('cols').valueAsNumber,rows=field('rows').valueAsNumber;
    if(source.value==='alpha')return alphaCage(m,skin.target,measure(m,skin.target),cols,true);
    if(![cols,rows].every(n=>Number.isInteger(n)&&n>=1&&n<=32))throw Error('请指定 1 到 32 之间的整数格数');
    return regularCage(...cageBounds(skin.mesh.vertices),cols,rows);
  }
  el('[data-preview]').onclick=async()=>{
    reset(true);
    try{
      const v=version,m=model(),expectRevision=m.revision,mesh=await createMesh(m);
      if(v!==version||model()!==m||m.revision!==expectRevision)return;
      const cmd={op:'skin.retopology',id:skin.id,mesh,expectRevision,maxDistance:field('distance').valueAsNumber};
      if(field('preserve').checked)cmd.preserveMotion=true;
      if(field('error').value)cmd.maxError=field('error').valueAsNumber;
      const result=planRetopology(m,index(),cmd);
      draft=preview(cmd);pending=cmd;ids=result.report.map(r=>r.id);
      report.textContent=result.report.map(describe).join('\n\n');
      review.disabled=!draft?.model;apply.disabled=false;
    }catch(e){report.textContent=e.message;notify(e.message);}
  };
  review.onclick=async()=>{
    const token=version,m=model(),fps=frameRate?.()??24;
    const check=()=>{
      if(token!==version||model()!==m||m.revision!==pending.expectRevision||!draft.active())
        throw Error('工程或网格预览已变化，请重新预览');
    };
    const jump=time=>{
      try{check();draft=preview(pending,time);}
      catch(e){notify(e.message);}
    };
    const progress=(t,d)=>{output.textContent='正在比较 '+t.toFixed(2)+' / '+d.toFixed(2)+' 秒';};
    try{
      check();review.disabled=apply.disabled=true;
      progress(0,m.animation.duration);
      const result=await reviewRetopology(m,draft.model,ids,fps,check,progress);
      showRetopology(output,result,jump);
    }catch(e){if(version===token){output.textContent=e.message;notify(e.message);}}
    finally{if(version===token)review.disabled=apply.disabled=false;}
  };
  el('[data-back]').onclick=()=>reset(true);
  apply.onclick=async()=>{try{await dispatch(pending);reset();}catch(e){notify(e.message);}};
  return item=>{if(item!==skin){reset();skin=item;}};
}
