import {mountMotionWindow} from './vision-anime-window.mjs';

export function mountMotionTargets(host,{model,service,choose}){
  const panel=document.createElement('details');
  panel.innerHTML='<summary>按动作范围找部件</summary><label>目标材质<select data-kind></select></label><label>原稿范围（左、上、右、下）<input data-region></label><button data-measure>查找范围内的部件</button><label>可见部件<select data-options></select></label><output aria-live="polite"></output><button data-use disabled>在编辑器中选中</button>';
  host.append(panel);
  const el=k=>panel.querySelector('[data-'+k+']'),output=panel.querySelector('output');
  for(const [k,v] of Object.entries({clothing:'衣物',hair:'头发',skin:'裸肤',accessory:'饰品',face:'面部',strand:'发束',body:'身体'}))el('kind').add(new Option(v,k));
  const region=el('region'),refreshMap=mountMotionWindow(panel,{model,region});
  let current,revision,rows=[],serial=0;
  function clear(){
    serial++;rows=[];el('options').replaceChildren();el('use').disabled=true;output.textContent='';
  }
  function detail(){
    const row=rows[el('options').selectedIndex];el('use').disabled=!row;
    output.textContent=row?'范围内 '+row.insidePixels+' 像素 · 范围外 '+row.outsidePixels+' 像素 · '+(
      row.basis==='conflicting-visible-points'?'该绘片的点标记含 '+row.pointMaterials.join('、')+'，需检查局部归属':
      row.basis==='visible-geometry'?'仅有几何位置，需要核对归属':row.basis==='confirmed'?'已确认归属':'材质候选，需核对'):'范围内没有可选的绘片';
  }
  el('measure').onclick=async()=>{
    clear();const request=serial,doc=model(),rev=doc.revision;
    try{
      const bounds=region.value.trim().split(/[\s,，]+/).map(Number);
      if(bounds.length!==4||!bounds.every(Number.isFinite))throw Error('请在原画拖选范围或输入四个坐标');
      output.textContent='正在核对可见边界…';
      const result=await service({op:'structure.motionTargets',kind:el('kind').value,region:bounds});
      if(serial!==request||doc!==model()||rev!==doc.revision)return;
      rows=[...result.candidates,...result.geometryOnly];
      el('options').replaceChildren(...rows.map(p=>new Option(p.part+' · '+p.material,p.part)));detail();
    }catch(e){if(serial===request)output.textContent=e.message;}
  };
  el('use').onclick=()=>{
    const row=rows[el('options').selectedIndex];
    if(row&&model()===current&&current.revision===revision)choose(row);
  };
  el('options').onchange=detail;el('kind').onchange=clear;region.addEventListener('input',clear);
  function refresh(){
    const m=model();if(current!==m||revision!==m.revision){clear();current=m;revision=m.revision;}
    refreshMap();
  }
  panel.ontoggle=refresh;return refresh;
}
