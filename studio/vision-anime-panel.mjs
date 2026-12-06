import {mountMotionWindow} from './vision-anime-window.mjs';
import {paintMethodField} from './paint-method-field.mjs';
import {mountFootRegions} from './footwear-region-panel.mjs';
import {mountFootStack} from './footwear-stack-panel.mjs';
import {mountFootSkinReferences} from './footwear-skin-panel.mjs';

function mountFootwear(panel,{model,part,service,dispatch,preview,notify}) {
  const box=document.createElement('fieldset');
  box.innerHTML='<legend>鞋面与脚部归属</legend><button data-footwear>复核可见鞋面</button><output data-footwear-result></output>';
  panel.append(box);
  const button=box.querySelector('button'),out=box.querySelector('output');
  const pair=mountFootRegions(box,{model,part,dispatch,preview,notify});
  const stack=mountFootStack(box,{model,part,dispatch,preview,notify});
  const skin=mountFootSkinReferences(box,{model,part,dispatch,notify});
  const reasons={'outside-parser-view':'完整取景未覆盖该绘片','both-context-views-low':'两个视图均缺少鞋面证据','paired-context-and-visible-ankle':'两次取景与脚踝位置一致','insufficient-visible-paint':'可见像素不足','insufficient-ankle-support':'脚踝位置不足以支持整件','mixed-source-paint':'同一绘片的像素投票不一致','score-disagreement':'模型分数不足或相互冲突','source-paint-matches-face':'画色与已辨认的脸部接近'};
  const refresh=()=>{
    box.hidden=!model().structure;
    button.hidden=document.body.dataset.live!=='true';
    const p=part(),r=p?.footwearReview,s=model().structure?.footwearReview;
    out.textContent=r?([r.decision==='shoe'?'候选鞋面':r.decision==='other'?'其他表面':'待局部确认',
      r.reason==='matches-confirmed-skin'?'画色与已确认肌肤 '+r.skinPaintEvidence.id+' 接近':
        r.reason==='matches-inferred-upper-skin'?'画色与模型推测的脸部或手臂 '+r.skinPaintEvidence.id+' 一致，需核对脚部原画':reasons[r.reason]??r.reason,
      r.sideHypothesis?('角色'+(r.sideHypothesis==='left'?'左脚':'右脚')+'候选'):
        r.sideReason==='both-sides-in-source-paint'?'同一绘片包含双脚证据，可查看局部候选':r.decision==='shoe'?'请局部确认所属脚及转轴':'',
      r.axisSource==='reviewed-foot-ankle'?'轴根采用已保存的踝点':'',
      r.sideDistanceEvidence?'该绘片的全部可见像素均处于已确认踝点的独立近区':'',
      s?.context?.anklePair?.distinguishable===false?'两踝落在同一像素范围，请在肢体面板核对原画中的位置':'',
      r.reason==='insufficient-ankle-support'?'可在肢体面板确认踝点，再复核鞋面':'',
      '原归属 '+r.original.kind,p.status==='confirmed'?'当前已确认 '+p.kind:''].filter(Boolean).join(' · ')):s?'本次鞋面候选 '+(s.counts.shoe??0)+' 件':'';
    pair();stack();skin();
  };
  button.onclick=async()=>{
    button.disabled=true;
    try{
      const value=await service({op:'structure.footwearReview'});
      await dispatch({op:'structure.import',value});
      notify('鞋面候选 '+(value.footwearReview.counts.shoe??0)+' 件，可在部件和转轴中确认');
    }catch(e){notify(e.message);}
    finally{button.disabled=false;refresh();}
  };
  return refresh;
}

export function mountAnimeReview(panel,{model,part,service,dispatch,preview,notify}) {
  const footwear=mountFootwear(panel,{model,part,service,dispatch,preview,notify});
  const box=document.createElement('fieldset');
  box.innerHTML='<legend>复核肢体材质和局部摆轴</legend><output data-material></output><label><input type="checkbox" data-fusion>融合两个解析器的材质候选</label><output data-fusion-result></output><label>当前部件的动作范围<input data-region placeholder="左 上 右 下，静止 SVG 坐标"></label><label>根至梢方向<input data-direction value="0 1"></label><button data-refine>复核当前动漫候选</button><output data-axis-review></output>';
  panel.append(box);
  const field=k=>box.querySelector('[data-'+k+']'),button=field('refine');
  const method=paintMethodField(field('fusion'));
  const live=document.body.dataset.live==='true';
  const windowMap=live?mountMotionWindow(box,{model,part,region:field('region'),direction:field('direction')}):null;
  let currentPart,previousFusion;
  function refresh(){
    footwear();
    const s=model().structure,p=part(),r=p?.materialReview,a=p?.motionWindowReview;
    if((s?.materialFusion?.method??null)!==previousFusion){
      previousFusion=s?.materialFusion?.method??null;method.restore(s?.materialFusion);
    }
    if(p?.id!==currentPart){
      currentPart=p?.id;field('region').value=a?.region.join(' ')??'';field('direction').value=a?.direction.join(' ')??'0 1';
    }
    box.hidden=s?.method!=='see-through-19-native-paint';
    box.querySelectorAll('input,button').forEach(el=>el.hidden=!live);
    box.querySelectorAll('label').forEach(el=>el.hidden=!live);
    field('material').textContent=r?'初始 '+r.original.kind+' · 复核 '+r.proposed+' · 当前 '+p.kind+'（'+p.status+'） · '+r.reason
      :p?'初始 '+p.kind+' · '+p.status:'';
    const fusion=p?.fusionReview;
    field('fusion-result').textContent=fusion?'融合候选 '+fusion.proposed+' · '+Object.entries(fusion.scores)
      .sort((a,b)=>b[1]-a[1]).slice(0,2).map(([k,v])=>k+' '+v.toFixed(2)).join(' / '):'';
    field('axis-review').textContent=a?(a.axis?'局部轴 '+a.axis.root.join(', ')+' → '+a.axis.tip.join(', ')+' · 可在“转轴”中选用':a.reason):'';
    windowMap?.();
  }
  button.onclick=async()=>{
    button.disabled=true;
    try{
      const cmd={op:'structure.animeRefine'},region=field('region').value.trim();
      if(field('fusion').checked)cmd.fusion=method.value();
      if(region){
        const split=s=>s.trim().split(/[\s,，]+/).map(Number);
        cmd.part=part()?.id;cmd.region=split(region);cmd.direction=split(field('direction').value);
        if(!cmd.part||cmd.region.length!==4||cmd.direction.length!==2||![...cmd.region,...cmd.direction].every(Number.isFinite))throw Error('请输入四个范围坐标及两个方向分量');
      }
      const result=await service(cmd);await dispatch({op:'structure.import',value:result});
      const changes=Object.values(result.materialFusion?.counts??result.animeReview.suggested).reduce((a,b)=>a+b,0);
      notify('已登记 '+changes+' 个材质复核结果 · '+result.animeReview.secondExpert);
    }catch(e){notify(e.message);}
    finally{button.disabled=false;refresh();}
  };
  refresh();return refresh;
}
