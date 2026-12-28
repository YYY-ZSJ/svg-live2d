import {showStrokeComparison} from './weight-comparison.mjs';
import {previewStroke} from './weight-motion-preview.mjs';

const percent=x=>+(x*100).toFixed(3)+'%';
function describe({raw,verified,share},fps){
  const where=raw.worst,worst=where?'限制来自 '+where.id+' 的面 '+where.face+'，'+
    +where.time.toFixed(4)+' 秒，'+where.cause+'。':'';
  const result=verified?'建议保留本笔改动的 '+percent(share)+'，复测最低面积比 '+percent(verified.minimum)+
    '，翻面 '+verified.folds+' 处。':'未找到通过复测的改动比例，建议缩小范围。';
  return '主轴 '+fps+' 帧/秒，共 '+raw.samples+' 个时刻，'+raw.meshes+' 张网格。'+
    '防翻前最低面积比 '+percent(raw.original)+' → '+percent(raw.minimum)+'，翻面 '+raw.priorFolds+' → '+raw.folds+' 处。'+
    worst+result+(raw.edgeOn?' 侧对镜头的 '+raw.edgeOn+' 个网格姿态未计。':'');
}

export function mountStrokeReview(host,{model,dispatch,notify,redraw,current,bone,frameRate}){
  const label=document.createElement('label'),enabled=document.createElement('input');
  enabled.type='checkbox';label.append(enabled,'落笔前试刷主轴');host.append(label);
  const panel=document.createElement('div'),status=document.createElement('output');
  panel.hidden=true;status.setAttribute('aria-label','主轴试刷报告');const plot=document.createElement('div');panel.append(status,plot);host.append(panel);
  panel.style.cssText='padding:6px 0;line-height:1.55;overflow-wrap:anywhere';
  function button(name){
    const b=document.createElement('button');b.textContent=name;panel.append(b);return b;
  }
  const apply=button('按建议落笔'),original=button('按原笔迹落笔'),cancel=button('取消试刷');
  let pending,source,revision;
  function observe(){
    if(pending&&(source!==model()||revision!==source.revision))clear();
  }
  function clear(){
    pending?.abort();pending=null;source=null;panel.hidden=true;status.textContent='';plot.replaceChildren();
    apply.onclick=original.onclick=null;
  }
  cancel.onclick=enabled.onchange=clear;
  async function review(cmd,ids,root){
    clear();
    if(!enabled.checked||cmd.op!=='skin.brush')return false;
    pending=new AbortController();source=model();revision=cmd.expectRevision;
    const {signal}=pending,fps=frameRate?.()??24;
    const check=()=>{
      signal.throwIfAborted();
      if(!root.isConnected||current()?.id!==cmd.id||bone()!==cmd.bone||model()!==source||source.revision!==revision)
        throw Error('工程或选区已变更，请重新试刷');
    };
    window.addEventListener('keydown',e=>{
      if(e.key==='Escape'){e.preventDefault();e.stopPropagation();clear();}
    },{capture:true,signal});
    apply.hidden=original.hidden=true;panel.hidden=false;
    status.textContent='试刷主轴中，按 Esc 取消';
    const progress=(time,total)=>{status.textContent='试刷主轴 '+percent(time/total)+'，按 Esc 取消';};
    function fail(error){
      if(signal.aborted)return;
      clear();notify(error.message);
    }
    const save=command=>async()=>{
      try{check();}catch(error){fail(error);return;}
      clear();
      try{await dispatch(command);redraw();}catch(error){notify(error.message);}
    };
    try{
      check();
      const result=await previewStroke(model(),cmd,ids,fps,check,progress);
      check();status.textContent=describe(result,fps);
      showStrokeComparison(plot,result);
      if(result.recommended){apply.hidden=false;apply.onclick=save(result.recommended);}
      if(result.share!==1){original.hidden=false;original.onclick=save(result.full);}
      panel.scrollIntoView({block:'nearest'});
    }catch(error){fail(error);}
    return true;
  }
  return {review,clear,observe};
}
