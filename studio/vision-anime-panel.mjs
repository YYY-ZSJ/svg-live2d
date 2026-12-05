import {mountMotionWindow} from './vision-anime-window.mjs';

export function mountAnimeReview(panel,{model,part,service,dispatch,notify}) {
  const box=document.createElement('fieldset');
  box.innerHTML='<legend>复核肢体材质和局部摆轴</legend><output data-material></output><label>当前部件的动作范围<input data-region placeholder="左 上 右 下，静止 SVG 坐标"></label><label>根至梢方向<input data-direction value="0 1"></label><button data-refine>复核当前动漫候选</button><output data-axis-review></output>';
  panel.append(box);
  const field=k=>box.querySelector('[data-'+k+']'),button=field('refine');
  const live=document.body.dataset.live==='true';
  const windowMap=live?mountMotionWindow(box,{model,part,region:field('region'),direction:field('direction')}):null;
  let currentPart;
  function refresh(){
    const s=model().structure,p=part(),r=p?.materialReview,a=p?.motionWindowReview;
    if(p?.id!==currentPart){
      currentPart=p?.id;field('region').value=a?.region.join(' ')??'';field('direction').value=a?.direction.join(' ')??'0 1';
    }
    box.hidden=s?.method!=='see-through-19-native-paint';
    box.querySelectorAll('input,button').forEach(el=>el.hidden=!live);
    box.querySelectorAll('label').forEach(el=>el.hidden=!live);
    field('material').textContent=r?'初始 '+r.original.kind+' · 复核 '+r.proposed+' · 当前 '+p.kind+'（'+p.status+'） · '+r.reason
      :p?'初始 '+p.kind+' · '+p.status:'';
    field('axis-review').textContent=a?(a.axis?'局部轴 '+a.axis.root.join(', ')+' → '+a.axis.tip.join(', ')+' · 可在“转轴”中选用':a.reason):'';
    windowMap?.();
  }
  button.onclick=async()=>{
    button.disabled=true;
    try{
      const cmd={op:'structure.animeRefine'},region=field('region').value.trim();
      if(region){
        const split=s=>s.trim().split(/[\s,，]+/).map(Number);
        cmd.part=part()?.id;cmd.region=split(region);cmd.direction=split(field('direction').value);
        if(!cmd.part||cmd.region.length!==4||cmd.direction.length!==2||![...cmd.region,...cmd.direction].every(Number.isFinite))throw Error('请输入四个范围坐标及两个方向分量');
      }
      const result=await service(cmd);await dispatch({op:'structure.import',value:result});
      const changes=Object.values(result.animeReview.suggested).reduce((a,b)=>a+b,0);
      notify('已登记 '+changes+' 个材质复核结果 · '+result.animeReview.secondExpert);
    }catch(e){notify(e.message);}
    finally{button.disabled=false;refresh();}
  };
  refresh();return refresh;
}
