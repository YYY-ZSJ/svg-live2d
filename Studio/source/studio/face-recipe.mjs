import {faceCandidates} from './face-parts-panel.mjs';
import {eyeCandidates,planEyes} from './face-eyes.mjs';
import {fields} from './ai-cues.mjs';
import {faceDefaults,faceParts,facePlan} from './face-forms.mjs';
import {measureFace} from './face-layout.mjs';

export function turnGroups(rig){
  return [...new Set((rig.forms??[]).filter(f=>f.face).map(f=>f.face.group))];
}

function turnParts(spec,existing,candidates){
  if(spec!==undefined){
    fields(spec,Object.keys(faceParts),'turn.parts');
    return Object.entries(spec).flatMap(([role,ids])=>
      (Array.isArray(ids)?ids:[ids]).map(target=>({target,role})));
  }
  if(existing.length)return existing.map(f=>({target:f.target,role:f.face.role,depth:f.face.depth}));
  return candidates.filter(row=>row.role);
}

export function planTurn(model,turn,candidates){
  const options=turn===true?{}:fields(turn,['group','parts','depth','horizontal','vertical','origin','yaw','pitch'],'turn');
  const groups=turnGroups(model.rig);
  if(!options.group&&groups.length>1)throw Error('请用 turn.group 指定要调整的转头组');
  const {group=groups[0]??faceDefaults.group,parts,depth={},...settings}=options;
  const existing=(model.rig.forms??[]).filter(f=>f.face?.group===group);
  if(!existing.length&&model.rig.projection)
    throw Error('已有投影视角，请避免在同一角色上重复绑定转头');
  const skull=existing.find(f=>f.face.role==='face');
  const defaults=skull?{yaw:skull.axes[0].parameter,pitch:skull.axes[1].parameter,
    horizontal:skull.face.horizontal,vertical:skull.face.vertical,origin:skull.face.origin}:{};
  const rows=turnParts(parts,existing,candidates);
  if(rows.length<2)throw Error('请用 turn.parts 指定一个脸廓和至少一个分层部件');
  fields(depth,rows.map(r=>r.target),'turn.depth');
  const list=rows.map(({target,role,depth:old})=>({target,role,
    depth:Object.hasOwn(depth,target)?depth[target]:old??faceParts[role].depth}));
  const measured=measureFace(model,list.map(p=>p.target));
  const {command,report}=facePlan(model,list,measured,{group,...defaults,...settings});
  return {commands:command.commands,summary:{group,parts:report.length,kept:report.reduce((sum,r)=>sum+r.kept,0)}};
}

function axisForm(rig,target,name,parameter,range,pivot,values){
  const id='face-'+name+'-'+target;
  const prior=rig.forms?.find(f=>f.id===id);
  if(prior&&(prior.target!==target||prior.axes.length!==1||prior.axes[0].parameter!==parameter||prior.keys.some(k=>k.locked||!k.generated)))
    throw Error('这个关键形有锁定或手工绘制的格点 '+id);
  const conflict=rig.forms?.find(f=>f.id!==id&&f.target===target&&f.axes.some(a=>a.parameter===parameter));
  if(conflict)throw Error('已有同轴关键形 '+conflict.id);
  const commands=[],p=rig.parameters[parameter];
  const min=range[0],max=range.at(-1);
  if(p&&(p.min!==min||p.max!==max||(p.default??0)!==0||p.repeat))
    throw Error(parameter+' 已有不同值域，请明确选择独立参数');
  if(!p)commands.push({op:'param.set',id:parameter,value:{min,max,default:0}});
  const keys=range.map((v,i)=>({at:[v],value:values[i],generated:true}));
  commands.push({op:'form.set',value:{id,target,axes:[{parameter,keys:range}],pivot,keys}});
  return commands;
}

export function planMouth(model,input,candidates){
  const mouths=candidates.filter(c=>c.role==='mouth');
  if(input===true&&mouths.length!==1)throw Error('需要指定唯一的口型图层');
  const value=input===true?mouths[0].target:input;
  const {target,width=1,height=1.8,parameter='open'}=typeof value==='string'?{target:value}:
    fields(value,['target','width','height','parameter'],'mouth');
  if(!target||![width,height].every(v=>Number.isFinite(v)&&v>0))throw Error('请指定口型目标和正的宽高倍率');
  const {center,size}=measureFace(model,[target]).get(target);
  const pivot=[center[0],center[1]-size[1]/2];
  return axisForm(model.rig,target,'mouth',parameter,[0,1],pivot,[{scale:[1,1]},{scale:[width,height]}]);
}

export function planRoll(model,input){
  if(model.rig.bone)throw Error('此工程已有整体旋转骨骼');
  const {target,angle=30,parameter='roll'}=typeof input==='string'?{target:input}:fields(input,['target','angle','parameter'],'roll');
  if(!target||!Number.isFinite(angle)||angle<=0||angle>90)throw Error('请指定歪头图层和 0 至 90° 的正角度');
  const {center}=measureFace(model,[target]).get(target);
  return axisForm(model.rig,target,'roll',parameter,[-30,0,30],center,[{angle:-angle},{angle:0},{angle}]);
}

export function faceRecipe({model,index},spec,candidates=faceCandidates(model.source.svg)){
  fields(spec,['revision','turn','eyes','gaze','mouth','roll'],'face');
  if(spec.revision!==undefined&&spec.revision!==model.revision)
    throw Object.assign(Error('源稿版本已变，当前 revision '+model.revision),{at:'revision'});
  const commands=[],locations=[],summary={},created=new Set();
  function add(name,plan){
    try{
      for(const command of plan()){
        if(command.op==='param.set'){
          if(created.has(command.id))throw Error('不同控制重复占用参数 '+command.id);
          created.add(command.id);
        }
        commands.push(command);locations.push(name);
      }
    }catch(error){error.at??=name;throw error;}
  }
  if(spec.turn!==undefined)add('turn',()=>{
    const result=planTurn(model,spec.turn,candidates);
    summary.turn=result.summary;
    return result.commands;
  });
  if(spec.roll!==undefined)add('roll',()=>planRoll(model,spec.roll));
  if(spec.mouth!==undefined)add('mouth',()=>planMouth(model,spec.mouth,candidates));
  if(spec.eyes!==undefined||spec.gaze!==undefined)add(spec.eyes!==undefined?'eyes':'gaze',
    ()=>planEyes(model,index,spec,eyeCandidates(candidates),commands));
  if(!commands.length)throw Error('没有要新增或修改的头像绑定');
  return {command:{op:'batch',expectRevision:spec.revision??model.revision,commands},locations,summary};
}
