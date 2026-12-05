import {importSvgFile} from './import-browser.mjs';
import {svgXml} from './model.mjs';
import {forecastView} from './view-forecast.mjs';

export function mountViewPanel({host,model,selected,svg,dispatch,notify}){
  const box=document.createElement('details');
  box.innerHTML='<summary>额外视角与局部补形</summary><label>透明补片原稿<input type="file" accept=".svg,image/svg+xml" data-file></label><img data-donor hidden style="max-width:100%"><label>补片 ID<input data-id></label><label>随动父组<input data-parent></label><button data-pick>使用所选组</button><label>画在此同级对象之前（可选）<input data-before></label><label>控制参数<select data-param></select></label><label>新角度极限<input data-limit type="number" step="any"></label><label>地标模型<select data-mode><option value="similarity">等比旋转平移</option><option value="affine">仿射</option></select></label><label>地标，每行参考 x y、父局部 x y<textarea data-pairs rows="4"></textarea></label><button data-mark>点选一对地标</button><label>允许最大配准误差（父局部单位）<input data-tolerance type="number" min="0" step="any" value="1"></label><label>补形部位与参考依据<input data-note></label><button data-check>预报显露</button><output data-status></output><img data-result hidden style="max-width:100%"><button data-apply>保存视角修正</button><label>已有视角<select data-list></select></label><label><input type="checkbox" data-keep>移除时保留当前动作范围</label><button data-remove>移除视角修正</button>';
  host.append(box);const f=k=>box.querySelector('[data-'+k+']');
  let reference=null,checked=null,unmark=()=>{};
  function action(k,fn){f(k).onclick=async()=>{try{await fn();}catch(e){notify(e.message);}};}
  function stale(){checked=null;f('result').hidden=true;f('status').textContent='';}
  for(const e of box.querySelectorAll('input,select,textarea'))if(![f('list'),f('keep')].includes(e))e.addEventListener('input',stale);
  f('file').onchange=async()=>{
    unmark();stale();reference=null;f('donor').hidden=true;
    const file=f('file').files[0];if(!file)return;
    try{
      const doc=await importSvgFile(file);if(f('file').files[0]!==file)return;
      reference={...doc.source,view:doc.view};
      const [, ,width,height]=doc.view;
      const tree=[doc.source.svg[0],{...doc.source.svg[1],width:String(width),height:String(height),viewBox:doc.view.join(' ')},...doc.source.svg.slice(2)];
      f('donor').src='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(svgXml(tree));f('donor').hidden=false;
    }catch(e){notify(e.message);}
  };
  action('pick',()=>{f('parent').value=selected()??model().source.svg[1].id;stale();});
  action('mark',()=>{
    unmark();if(!reference)throw Error('先打开透明补片');
    const scene=svg(),parent=scene.getElementById(f('parent').value);
    if(!['g','svg'].includes(parent?.localName)||parent.closest('[data-model-surface]'))throw Error('需要具有可逆局部坐标的父组，非线性表面请在静止姿态标注');
    const img=f('donor');let from=null;
    function referencePoint(e){
      const rect=img.getBoundingClientRect(),[x,y,w,h]=reference.view;
      from=[x+(e.clientX-rect.left)*w/rect.width,y+(e.clientY-rect.top)*h/rect.height];
      f('status').textContent='在角色画布上点同一地标';scene.addEventListener('click',targetPoint,true);
    }
    function targetPoint(e){
      e.preventDefault();e.stopImmediatePropagation();
      const m=parent.getScreenCTM();if(!m||!from){unmark();return;}
      const p=new DOMPoint(e.clientX,e.clientY).matrixTransform(m.inverse());
      if(![p.x,p.y].every(Number.isFinite)){unmark();notify('目标局部坐标退化');return;}
      f('pairs').value=[f('pairs').value.trim(),[...from,p.x,p.y].map(v=>+v.toFixed(5)).join(' ')].filter(Boolean).join('\n');
      unmark();stale();
    }
    unmark=()=>{img.removeEventListener('click',referencePoint);scene.removeEventListener('click',targetPoint,true);unmark=()=>{};};
    img.addEventListener('click',referencePoint,{once:true});f('status').textContent='先在上方补片上点一个地标';
  });
  function command(){
    if(!reference)throw Error('请选择额外视角的 SVG 原稿');
    const pairs=f('pairs').value.trim().split(/\r?\n/).filter(Boolean).map(line=>{
      const v=line.trim().split(/[\s,，]+/).map(Number);
      if(v.length!==4||!v.every(Number.isFinite))throw Error('每行地标需要四个坐标');
      return {from:v.slice(0,2),to:v.slice(2)};
    });
    return {op:'view.apply',id:f('id').value.trim(),reference,parent:f('parent').value.trim(),before:f('before').value.trim()||undefined,
      parameter:f('param').value,limit:f('limit').valueAsNumber,pairs,maxError:f('tolerance').valueAsNumber,mode:f('mode').value,note:f('note').value};
  }
  action('check',async()=>{
    const m=model(),cmd=command(),report=await forecastView(m,cmd);
    if(model()!==m||model().revision!==report.revision||JSON.stringify(cmd)!==JSON.stringify(command()))throw Error('预报期间工程或地标发生了变化，请重新预报');
    checked=report;f('result').src=report.image;f('result').hidden=false;
    f('status').textContent='地标最大偏差 '+report.fit.max.toFixed(3)+' · '+report.size.join('×')+' 像素 · '+report.samples.map(s=>s.value+'° 改变 '+s.changed+' 像素').join('，');
  });
  action('apply',async()=>{const cmd=command();if(checked){cmd.expectRevision=checked.revision;cmd.expectReferenceFingerprint=checked.referenceFingerprint;}await dispatch(cmd);});
  action('remove',()=>dispatch({op:'view.remove',id:f('list').value,keepRange:f('keep').checked}));
  box.addEventListener('toggle',()=>{if(!box.open)unmark();});
  function refresh(){
    unmark();if(checked&&checked.revision!==model().revision)stale();
    for(const [name,ids] of [['param',Object.keys(model().rig.parameters)],['list',(model().viewCorrections??[]).map(r=>r.id)]]){
      const old=f(name).value;f(name).replaceChildren(...ids.map(id=>new Option(id,id)));if(ids.includes(old))f(name).value=old;
    }
    f('remove').disabled=!f('list').length;
  }
  refresh();return refresh;
}
