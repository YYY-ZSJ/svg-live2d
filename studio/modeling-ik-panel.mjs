import {applyConstraintKeys} from './animated-constraints.mjs';
import {ikPoseKeys,ikRamp} from './ik-keys.mjs';
import {targetFromRoot,targetInRoot} from './modeling-chain.mjs';
import {controlPreview} from './modeling-control.mjs';
import {ikFields,chainChoices,fieldMode,loadChain,readIk,showPose} from './modeling-ik-fields.mjs';
import {ikStage} from './modeling-ik-stage.mjs';

export function mountIkEditor(host,{model,svg,dispatch,notify,observe,pause,preview,exportPose,frameRate,seek,onSaved,before}){
  const {panel,f}=ikFields(host);
  before?.before(panel);
  let active,lastModel,stamp,kind,previousSpace,displayed,animated;
  const visible=()=>!panel.hidden&&panel.open&&host.open;
  const read=()=>readIk(f,active),time=()=>exportPose?.().time??0;
  const fps=()=>frameRate?.()??24;
  const fail=e=>{f.output.textContent=e.message;notify(e.message);};
  const trial=controlPreview(panel,preview,()=>command(stage.drag),()=>f.keyed.checked?time():undefined,fail);
  const stage=ikStage(f,{model,svg,observe,pause,read,move:trial.schedule,
    commit:drag=>save('target',drag),cancel:()=>{trial.reset();render(observe());}});
  function clock(){
    if(!f.keyed.checked)return;
    const duration=f.frames.valueAsNumber/fps();
    const text=fps()+' fps · '+time().toFixed(3)+' s → '+(time()+duration).toFixed(3)+' s';
    if(f.clock.textContent!==text)f.clock.textContent=text;
  }
  function render(report){
    if(!visible()){stage.hide();return;}
    if(!stage.drag&&report!==displayed&&f.keyed.checked&&active){
      const pose=applyConstraintKeys(active,report?.modeling?.properties?.constraints[active.id]);
      showPose(f,pose,model().view);fieldMode(f,animated);
    }
    displayed=report;clock();stage.draw(report,read());
  }
  function refresh(next,item,force=false){
    kind=next;active=item?.type==='ik'?item:null;panel.hidden=kind!=='constraint'||!!item&&!active;
    if(!visible()){stage.hide();trial.reset();if(panel.hidden)lastModel=null;return;}
    const m=model(),id=active?.id??'',key=m.revision+'/'+id;
    if(lastModel!==m||stamp!==key||force){
      if(stage.drag)notify('工程已更新，请在最新姿态重选 IK 目标');
      const changed=lastModel!==m||f.id.value!==id;
      stage.hide();trial.reset();lastModel=m;stamp=key;displayed=null;
      animated=!!active&&[m.animation,...m.animation.clips??[]].some(owner=>
        owner.propertyTracks?.some(r=>r.kind==='constraint'&&r.target===id));
      if(changed||!active)f.keyed.checked=animated;
      loadChain(f,m.rig,active);previousSpace=f.space.value;
      showPose(f,active??{},m.view);fieldMode(f,animated);
    }
    render(observe());
  }
  function command(drag,scope='all'){
    const c=drag?{...drag.constraint,target:targetFromRoot(model().rig,drag.constraint,drag.point,drag.report)}:read();
    if(!f.keyed.checked)return {op:'constraint.set',value:c};
    if(scope==='enter'||scope==='leave')return ikRamp(model(),c,time(),f.frames.valueAsNumber,fps(),scope==='enter'?1:0);
    return ikPoseKeys(model(),c,time(),drag?'target':scope);
  }
  async function save(scope,drag){
    try{
      const cmd=command(drag,scope),id=f.id.value.trim(),t=time(),keyed=f.keyed.checked;
      cmd.expectRevision=drag?.revision??model().revision;
      trial.reset();await dispatch(cmd);onSaved(id);if(keyed)await seek(t);
    }catch(e){trial.reset();render(observe());fail(e);}
  }
  f.keyed.onchange=async()=>{
    try{
      trial.reset();refresh(kind,active,true);
      if(f.keyed.checked)await seek(time());
    }catch(e){fail(e);}
  };
  f.save.onclick=()=>save('all');f.point.onclick=()=>save('target');f.weight.onclick=()=>save('mix');
  f.enter.onclick=()=>save('enter');f.leave.onclick=()=>save('leave');f.frames.oninput=clock;
  f.try.onclick=trial.apply;f.back.onclick=()=>{trial.reset();refresh(kind,active,true);};
  f.first.onchange=()=>{
    chainChoices(f,model().rig.bones??[],f.second.value,f.space.value);
    previousSpace=f.space.value;fieldMode(f,animated);render(observe());
  };
  f.others.onchange=()=>render(observe());
  f.second.onchange=f.solver.onchange=f.preserveVolume.onchange=()=>{fieldMode(f,animated);render(observe());};
  f.space.onchange=()=>{
    const c=read(),report=observe(),old={...c,targetBone:previousSpace||undefined};
    [f.x.value,f.y.value]=targetFromRoot(model().rig,c,targetInRoot(model().rig,old,report),report);
    previousSpace=f.space.value;render(report);
  };
  for(const input of [f.x,f.y])input.oninput=()=>render(observe());
  panel.addEventListener('focusin',()=>pause?.());
  panel.ontoggle=()=>refresh(kind,active);
  host.addEventListener('toggle',()=>refresh(kind,active));
  return {refresh,observe:render};
}
