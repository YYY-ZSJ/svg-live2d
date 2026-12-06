import {element} from './svg-dom.mjs';
import {pointSpace} from './posed-path-handle.mjs';

const reasons={
  'outside-region':'超出圈选区域',
  'insufficient-cover':'默认姿态前件覆盖不足',
  'grid-edge':'碰到采样窗口边缘',
  'removes-source':'移除了原稿已有填色',
  'no-new-fill':'没有新增填色采样点',
  'insufficient-motion':'整段动作中的显露证据不足'
};
const pointText=p=>p.map(x=>Number(x.toFixed(4))).join(', ');

export function mountExposureDiagnosis(section,{svg,inspectGeometry,verifyRule,notify}){
  section.innerHTML='<label>未通过的候选<select></select></label><p><output></output></p><button type="button">在当前姿态定位</button>';
  const list=section.querySelector('select'),note=section.querySelector('output'),button=section.querySelector('button');
  let result,marker;
  function clear(){
    if(marker){marker.remove();marker=null;button.textContent='在当前姿态定位';}
  }
  function describe(){
    clear();
    const failure=result?.rejectedContours?.[list.selectedIndex];
    button.disabled=!failure?.sample;
    if(!failure){note.textContent='';return;}
    const {sample,counts}=failure;
    const metrics=counts?` · 动作支持 ${counts.witnessed}/${counts.added} 个采样点，其中另有 ${counts.alwaysOtherForeground} 个始终被其他前件盖住`:'';
    note.textContent=sample
      ?`采样格 (${sample.cell.join(', ')}) · #${result.rule.material} 局部 (${pointText(sample.material)}) · #${result.rule.front} 默认姿态覆盖 ${sample.restFrontAlpha}/255`+metrics
      :'此判定没有单一触发位置'+metrics;
  }
  list.onchange=describe;
  button.onclick=()=>{
    try{
      if(marker){clear();return;}
      verifyRule();
      const sample=result.rejectedContours[list.selectedIndex].sample;
      const loc=pointSpace(svg(),result.rule.back,inspectGeometry()).screen(sample.back);
      const overlay=section.ownerDocument.getElementById('handles'),screen=overlay.getScreenCTM();
      const p=new DOMPoint(...loc).matrixTransform(screen.inverse());
      marker=element('g',{'data-exposure-point':'','pointer-events':'none','aria-label':'接触采样点',
        transform:`translate(${p.x} ${p.y}) scale(${1/Math.hypot(screen.a,screen.b)})`});
      marker.append(element('circle',{r:7,fill:'none',stroke:'white','stroke-width':4}),
        element('circle',{r:7,fill:'none',stroke:'#a33426','stroke-width':2}),
        element('path',{d:'M-11 0h8m6 0h8M0 -11v8m0 6v8',stroke:'#a33426','stroke-width':1.5}));
      overlay.append(marker);button.textContent='隐藏定位点';
    }catch(e){clear();notify(e.message);}
  };
  function set(report){
    result=report;
    const rows=report?.rejectedContours??[];
    list.replaceChildren(...rows.map((r,i)=>new Option(`${i+1} · ${r.field==='fill'?'填色':'描边'} · ${reasons[r.code]??r.code}`)));
    section.hidden=!rows.length;describe();
  }
  set(null);return {set,clear};
}
