import {validParamId} from './parameter-id.mjs';
import {timelineOwner} from './motion-owner.mjs';

export function switchChannels(member){
  return [member.parameter,...member.links??[]];
}

function checkGroup(group,used=new Set()){
  if(!group?.id||!Number.isFinite(group.fade)||group.fade<0||
    !Array.isArray(group.members)||group.members.length<2)throw Error('切换组至少需要两个选项和非负淡变秒数');
  for(const member of group.members){
    if(!member||!Array.isArray(member.links??[]))throw Error('切换组选项或跟随列表无效');
    for(const name of switchChannels(member)){
      if(!validParamId(name)||used.has(name))throw Error('切换参数无效或被重复分配 '+name);
      used.add(name);
    }
  }
}

export function checkPartSwitches(rig){
  const used=new Set();
  for(const group of rig.partSwitches??[])checkGroup(group,used);
  for(const name of used){
    const p=rig.parameters[name];
    if(!p||p.min!==0||p.max!==1||p.repeat)throw Error('切换组需要 0 到 1 的非循环参数 '+name);
  }
}

function switchPoints({members,fade},events,duration){
  let start=0,active=0,last=-1;
  const changes=[];
  for(const event of events){
    if(!Array.isArray(event)||event.length!==2)throw Error('需要一对切换时刻和参数名');
    const [time,name]=event;
    const choice=members.findIndex(m=>m.parameter===name);
    if(choice<0||!Number.isFinite(time)||time<0||time>duration||time<=last)
      throw Error('切换时刻应在片段内严格递增，请检查选项 '+name);
    last=time;
    if(!time)start=active=choice;
    if(choice===active)continue;
    changes.push({time,choice});active=choice;
  }
  const one=index=>members.map((_,i)=>Number(i===index));
  const rows=[[0,one(start)]];
  function add(t,values){
    if(t===rows.at(-1)[0])rows.pop();
    rows.push([t,values]);
  }
  for(const [i,{time,choice}] of changes.entries()){
    const next=one(choice);
    if(!fade){add(time,next);continue;}
    const initial=rows.at(-1)[1];
    add(time,initial);
    // If a new choice interrupts the fade, start it from this very mixture.
    const end=Math.min(time+fade,changes[i+1]?.time??duration);
    if(end===time&&time<duration)throw Error('淡变时长小于时间精度');
    const u=end===time+fade?1:Math.min(1,(end-time)/fade);
    add(end,initial.map((v,j)=>v+(next[j]-v)*u));
  }
  return rows;
}

export function switchTracks(group,events,duration){
  checkGroup(group);
  if(!Number.isFinite(duration)||duration<=0||!Array.isArray(events)||!events.length)
    throw Error('请提供有效时长和切换时刻');
  const rows=switchPoints(group,events,duration),curve=group.fade?'linear':'step';
  const tracks=Object.create(null);
  for(const [i,m] of group.members.entries()){
    for(const name of switchChannels(m))tracks[name]=rows.map(([time,values])=>[time,values[i],curve]);
  }
  return tracks;
}

// Bind only explicitly requested targets. Preserve existing color/alpha blend settings.
export function switchSetup(model,group,targets={}){
  checkGroup(group);
  const commands=[],bound=new Set(),rules=model.rig.composites??[];
  for(const [i,member] of group.members.entries()){
    for(const parameter of switchChannels(member)){
      const p=model.rig.parameters[parameter];
      if(!p)commands.push({op:'param.set',id:parameter,value:{min:0,max:1,default:Number(!i)}});
      const target=Object.hasOwn(targets,parameter)&&targets[parameter];
      if(!target)continue;
      if(bound.has(target))throw Error('同一绘片不能分配给多个切换参数 '+target);
      bound.add(target);
      const prior=rules.find(r=>r.target===target);
      if(prior?.parameter===parameter)continue;
      if(prior?.parameter)throw Error(target+' 已有透明度参数 '+prior.parameter);
      const id=prior?.id??'switch/'+target;
      if(!prior&&rules.some(r=>r.id===id))throw Error('已有同名合成规则 '+id);
      commands.push({op:'composite.set',value:{...prior,id,target,parameter}});
    }
  }
  commands.push({op:'partSwitch.set',value:group});
  return commands;
}

export function switchPlan(model,group,{targets,events,clip,replace=false}={}){
  const commands=switchSetup(model,group,targets);
  if(events){
    const {owner}=timelineOwner(model,clip);
    const tracks=switchTracks(group,events,owner.duration);
    for(const [name,keys] of Object.entries(tracks)){
      if(owner.tracks[name]?.length&&!replace)throw Error('已有关键帧，请先确认覆盖 '+name);
      if(['add','multiply'].includes(owner.mix?.channels[name]?.mode))throw Error('切换不能写入相对混合轨道 '+name);
      if(!clip)commands.push({op:'track',name,keys});
    }
    if(clip)commands.push({op:'motion-clip',id:clip,tracks:{...owner.tracks,...tracks}});
  }
  return {op:'batch',expectRevision:model.revision,commands};
}
