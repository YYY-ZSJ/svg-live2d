import {analyzeExposure} from './exposure.mjs';
import {element} from './svg-dom.mjs';
import {visibleInstance} from './exposure-render.mjs';
import {inverseSurfaceMap,materialPoint} from './exposure-mesh.mjs';
import {mountExposureDiagnosis} from './exposure-diagnosis-panel.mjs';
import {mountExposureStudies,readStudy,writeStudy} from './exposure-study-panel.mjs';
import {mountExposureRange,showMissingRegion} from './exposure-range.mjs';

export function mountExposurePanel({host,model,index,svg,selected,dispatch,preview,restore,notify,saveAs,inspectGeometry,observe}) {
  const selectPart=(id,label)=>`<label>${label}<input data-e="${id}"></label><button data-e="pick-${id}">使用所选对象</button>`;
  host.innerHTML='<details><summary>局部显露与补全</summary><label>工程中的检查条件<select data-e="studies"></select></label><button data-e="load-study">载入条件</button> <button data-e="forget-study">移除条件</button><label>接触 ID<input data-e="id"></label>'+
    '<p>先核对表面归属，再查遮挡、裁剪，最后检查连接和绑定。原稿已有的表面优先复用。</p>'+
    selectPart('back','随动后件组')+selectPart('material','后件填色路径')+selectPart('front','遮住它的前件')+
    '<label><input type="checkbox" data-e="bridge">由两侧现存衣纹延续，可检查半透明材质</label>'+
    '<label><input type="checkbox" data-e="contour">修复原生衣纹轮廓，共用原路径的透明度和填色</label>'+
    '<label><input type="checkbox" data-e="corner">确认缺口内有一个由两侧直边相交形成的折角</label>'+
    '<label><input type="checkbox" data-e="source-span">确认缺口两侧原属同一条三次贝塞尔曲线，可合并相邻分段</label>'+
    '<label>未指定折角或同源曲线时<select data-e="curve-mode"><option value="">默认细分</option><option value="adaptive">按采样间距细分</option><option value="unsplit">保留单段曲线</option></select></label>'+
    '<label><input type="checkbox" data-e="paint-frame">轮廓包围框变化时，固定可见材质坐标</label>'+
    selectPart('outline','已确认共用此边的独立描边（可选）')+
    '<label>接触区域 · 后件局部点列<textarea data-e="roi" rows="2"></textarea></label><button data-e="capture">在画布圈选</button>'+
    '<label>接触依据<input data-e="evidence" placeholder="谁的表面、谁挡住、跟谁动"></label>'+
    '<label>时间轴采样秒数（可留空）<input data-e="times"></label>'+
    '<label>成片帧率<input data-e="fps" type="number" step="any" value="24"></label><button data-e="frames">按帧率重填全段与终点</button>'+
    '<label>单项极限<select data-e="axis-a"></select></label><label>联动参数（可选）<select data-e="axis-b"></select></label>'+
    '<button data-e="limits">加入单项和组合极限</button>'+
    '<label>自定义姿态名<input data-e="pose-name"></label><button data-e="capture-pose">加入当前参数组合</button>'+
    '<label>试摆姿态 · 可删除不适用的组合<textarea data-e="poses" rows="4"></textarea></label>'+
    '<small>试摆只取参数。骨骼轨道、物理回摆和循环接点请同时按时间采样。</small>'+
    '<label>参考姿态参数（可选 JSON）<input data-e="rest" placeholder="使用默认姿态"></label><label>采样长边 px<input data-e="resolution" type="number" min="16" max="1024" value="192" placeholder="192"></label>'+
    '<button data-e="save-study">保存检查条件</button> <button data-e="analyze">检查实际显露</button>'+
    '<p><output data-e="result"></output></p><div data-e="region"></div><div data-e="diagnosis" hidden></div>'+
    '<div data-e="inspect" hidden><label>极限试摆<select data-e="sample"></select></label><button data-e="view-pose">查看姿态</button></div>'+
    '<label>确认说明<input data-e="note"></label><button data-e="preview">预览补片</button> <button data-e="cancel">返回编辑</button> <button data-e="apply">应用补片</button> <button data-e="report">保存报告</button>'+
    '<label>已确认的局部补片<select data-e="applied"></select></label><button data-e="recheck">按原范围复查</button> <button data-e="remove">移除补片</button></details>';
  const el=k=>host.querySelector(`[data-e="${k}"]`), val=k=>el(k).value.trim();let result,checkedModel,stop=null;
  const diagnosis=mountExposureDiagnosis(el('diagnosis'),{svg,inspectGeometry,verifyRule,notify});
  function clearReport(){
    if(stop)stop();result=null;diagnosis.set(null);showMissingRegion(el('region'),null);el('result').textContent='';el('inspect').hidden=true;ready();
  }
  const studies=mountExposureStudies({field:el,action,model,index,dispatch,notify,clearReport});
  const range=mountExposureRange({field:el,action,model,observe,clearReport});
  function action(id,fn){el(id).onclick=async()=>{try{await fn();}catch(e){notify(e.message);}};}
  function resetContour(){for(const id of ['corner','source-span','paint-frame'])el(id).checked=false;}
  el('bridge').onchange=()=>{if(el('bridge').checked){el('contour').checked=false;resetContour();}};
  el('contour').onchange=()=>{if(el('contour').checked)el('bridge').checked=false;else resetContour();};
  for(const [id,other] of [['corner','source-span'],['source-span','corner']]){
    el(id).onchange=()=>{if(el(id).checked){el(other).checked=false;el('contour').checked=true;el('bridge').checked=false;}};
  }
  el('paint-frame').onchange=()=>{if(el('paint-frame').checked){el('contour').checked=true;el('bridge').checked=false;}};
  function ready(){
    const alreadyApplied=model().exposures?.some(row=>row.id===result?.rule.id);
    for(const id of ['preview','apply'])el(id).disabled=alreadyApplied||!result?.proposal;
    el('report').disabled=!result;
  }
  const stale=()=>result&&(checkedModel!==model()||result.sourceRevision!==model().revision);
  function refresh(){
    if(stop)stop();
    if(stale()){
      clearReport();el('result').textContent='工程已修改，可重新采样';
    }
    studies();range();ready();el('applied').replaceChildren(...(model().exposures??[]).map(r=>new Option(r.id,r.id)));
    el('recheck').disabled=el('remove').disabled=!el('applied').length;
    if(!val('times')&&!val('poses'))el('times').value=Array.from({length:13},(_,i)=>+(i*model().animation.duration/12).toFixed(6)).join(', ');
  }
  for(const key of ['front','back','material','outline'])action('pick-'+key,()=>{el(key).value=selected()??'';});
  action('capture',()=>{
    if(stop){stop();return;}
    const root=svg(),back=root.getElementById(val('back'));if(back?.localName!=='g')throw Error('先选定接触区域所属的后件组');
    const view=inspectGeometry().modeling,mesh=view.meshes[back.id];
    const cells=visibleInstance(back)!==back||view.folded[back.id]?.length?inverseSurfaceMap(mesh.surfaceMap,view.folded[back.id]):null;
    const points=[],drawn=[],line=element('polygon',{fill:'#dc7744','fill-opacity':'.15',stroke:'#ec7943','stroke-width':1.5,'vector-effect':'non-scaling-stroke','pointer-events':'none'});
    root.append(line);
    function point(event){
      event.preventDefault();event.stopImmediatePropagation();
      const mouse=new DOMPoint(event.clientX,event.clientY),p=mouse.matrixTransform(root.getScreenCTM().inverse());
      try{
        const local=cells?null:mouse.matrixTransform(back.getScreenCTM().inverse());
        const pair=local?[local.x,local.y]:materialPoint(cells,[p.x,p.y]);
        points.push(pair.map(n=>+n.toFixed(4)));
      }
      catch(e){notify(e.message);return;}
      drawn.push([p.x,p.y]);el('roi').value=JSON.stringify(points);line.setAttribute('points',drawn.map(v=>v.join(',')).join(' '));
    }
    root.addEventListener('click',point,true);el('capture').textContent='完成圈选';
    stop=()=>{root.removeEventListener('click',point,true);line.remove();el('capture').textContent='在画布圈选';stop=null;};
  });
  const rule=()=>readStudy(el);
  function verifyRule(){
    if(stale())throw Error('工程已修改，可重新采样');
    if(JSON.stringify(rule())!==JSON.stringify(result?.rule))throw Error('接触条件已修改，请重新检查');
  }
  function change(){
    verifyRule();
    return {op:'exposure.apply',candidate:result,note:val('note')};
  }
  action('view-pose',()=>{
    verifyRule();
    preview({op:'pose',values:result.samples[el('sample').value].pose});
  });
  async function analyze(){
    clearReport();el('analyze').disabled=el('recheck').disabled=true;el('result').textContent='正在采样';
    try{
      checkedModel=model();
      const checked=await analyzeExposure(checkedModel,rule());
      if(checkedModel!==model()||checked.sourceRevision!==model().revision)throw Error('采样期间工程发生变化，请重新检查');
      if(JSON.stringify(rule())!==JSON.stringify(checked.rule))throw Error('采样期间条件已改变，请重新检查');
      result=checked;diagnosis.set(result);showMissingRegion(el('region'),result);
      el('sample').replaceChildren(...result.samples.flatMap((s,i)=>s.pose?[new Option(s.name+' · 直接缺失 '+s.missing,i)]:[]));
      el('inspect').hidden=!el('sample').length;
      const peak=key=>Math.max(...checked.samples.map(s=>s[key]));
      const evidence=checked.proposal?.evidence,paint=checked.proposal?.paintBinding;
      el('result').textContent=`${checked.samples.length} 个姿态 · 已有后件峰值 ${peak('complete')} px · 其他前件遮挡峰值 ${peak('otherForeground')} px · 已有几何被裁剪峰值 ${peak('maskedGeometry')} px · 缺失并集 ${checked.missingUnion} px · 缺少接触证据 ${checked.unsupported} px`+
        (evidence?' · '+({'enclosed-void':'原路径内孔','two-sided-polynomial':'两侧曲线吻合','confirmed-line-corner':'由两侧直线求得已确认的折角'}[evidence.method])+'，可见运动支持 '+evidence.witnessed+' 像素':'')+
        (evidence?.representation==='source-span'?' · 相邻曲段可合并，最大控制点偏差 '+evidence.maxControlDeviationInBack.toPrecision(3)+' 个后件单位':'')+
        (checked.proposal?.spanWindow?' · 只在已遮挡的接触区重绘曲线，原路径保留':'')+
        (paint?.server?` · #${paint.server} 使用${paint.dependsOnBox?'对象包围框':'用户坐标'}`:'')+
        (checked.proposal?.paintBox?'，确认后将固定到修前的材质坐标':'')+
        (checked.compositing?' · 已在 '+checked.compositing.groups.length+' 个透明组的合成前核对遮挡':'')+
        (checked.transmission?.poses?' · '+(checked.transmission.defaultFrontRemoval?'切换绘序并核对默认前件后可辨认 ':'穿过上层衣料仍可辨认 ')+checked.transmission.additionalCells+' 个采样点（预乘通道差>'+checked.transmission.threshold+'）':'')+
        (checked.proposal?.outline?' · 共边描边两侧控制点已核对':'')+(checked.withheld?' · '+checked.withheld:'');
      if(!checked.missingUnion&&!checked.withheld)el('result').textContent+=peak('complete')?' · 采样范围未发现缺口，另查材质接缝':' · 未测到明确缺口，请核对动作范围和透明边缘';
    }catch(e){el('result').textContent=e.message;throw e;}finally{el('analyze').disabled=false;el('recheck').disabled=!el('applied').length;ready();}
  }
  action('analyze',analyze);
  action('recheck',()=>{
    const record=model().exposures.find(r=>r.id===val('applied'));
    writeStudy(el,record.rule);return analyze();
  });
  action('preview',()=>preview(change()));action('cancel',()=>restore());action('apply',()=>dispatch(change()));
  action('remove',()=>dispatch({op:'exposure.remove',id:val('applied')}));
  action('report',()=>saveAs('显露-'+result.rule.id+'.json',JSON.stringify(result,null,2),'application/json'));
  host.firstElementChild.ontoggle=()=>{if(!host.firstElementChild.open){diagnosis.clear();if(stop)stop();}};
  refresh.observe=()=>{diagnosis.clear();if(stale())refresh();};
  refresh();return refresh;
}
