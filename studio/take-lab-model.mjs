import {documentSession} from './model.mjs';
import {planPerformance} from './performance-plan.mjs';
import {reviewTake} from './take-review.mjs';

export function labProject(model){
  const current={...model,history:{cursor:0,entries:[]}};
  return documentSession(structuredClone(current)).model;
}

function apply(model,kind,settings){
  const session=documentSession(structuredClone(model)),commands=[];
  const animation=session.model.animation;
  const used=new Set([...(animation.clips??[]),...(animation.layers??[])].map(item=>item.id));
  const prefix=kind==='recording'?'take':'repair';
  let id=prefix;
  for(let n=2;used.has(id);n++)id=prefix+n;
  const summary=planPerformance(session.model,{[kind]:{id,...settings}},cmd=>commands.push(cmd));
  session.dispatch({op:'batch',commands});
  return {model:session.model,summary:summary[kind]};
}

export function openTake(model,frames){
  const report=reviewTake(model,frames);
  if(!report.channels.length)throw Error('当前角色没有匹配的面部参数。请先打开对应工程。');
  const take=apply(model,'recording',{frames,extend:true});
  const duration=take.model.animation.clips.find(c=>c.id===take.summary.id).duration;
  return {...take,frames,report,duration};
}

export function repairTake(take,repair){
  if(!take||!repair||repair.to>take.duration+1e-9)throw Error('请把修补锚点放在录制时段内');
  const result=apply(take.model,'repair',repair);
  if(result.summary.channels.some(id=>!take.report.channels.includes(id)))
    throw Error('调试页只修补录制中的面部参数');
  return {...result,repair:{id:result.summary.id,...repair}};
}

export function takeMarks({tracking,closed,gaps}){
  const marks=[];
  for(const [i,range] of (tracking?.missing.ranges??[]).entries())
    marks.push({label:'失跟',range,anchors:tracking.missing.anchors[i]});
  for(const [state,label] of Object.entries({idle:'无输入',waiting:'等待信号',calibrating:'校准'}))
    for(const range of tracking?.[state]?.ranges??[])marks.push({label,range});
  for(const range of closed?.ranges??[]){
    const exists=marks.find(m=>m.range[0]===range[0]&&m.range[1]===range[1]);
    if(exists)exists.label+=' · 闭眼';
    else marks.push({label:'闭眼',range});
  }
  for(const range of gaps.ranges)marks.push({label:'采样空档',range});
  return marks.sort((a,b)=>a.range[0]-b.range[0]);
}
