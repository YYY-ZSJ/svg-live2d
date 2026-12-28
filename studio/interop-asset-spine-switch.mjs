import {boundaries,crossing} from './bake-grid.mjs';
import {frameTime} from './interop-spine-sequence.mjs';
import {neighbor32} from './interop-spine-tracks.mjs';
import {bakeIssue} from './interop-asset-bake-plan.mjs';

const maxCuts=65534;

// Only the requested property and its own parameter enter the discrete
// clock. A clip's mix flag still determines the property fade envelope.
export function switchSource(model,{kind,id,parameter}){
  const field=kind==='tint'?'slots':kind+'s',label=kind==='order'?'绘序':'槽位「'+id+'」';
  function select(owner){
    const keys=parameter&&owner.tracks[parameter];
    return {id:owner.id,duration:owner.duration,tracks:keys?{[parameter]:keys}:{},
      mix:owner.mix?{channels:{}}:undefined,
      propertyTracks:(owner.propertyTracks??[]).filter(r=>r.kind===kind&&r.target===id)};
  }
  const used=owner=>owner.propertyTracks.length||parameter&&owner.tracks[parameter];
  const a=model.animation,master=select(a),clips=(a.clips??[]).map(select).filter(used);
  const ids=new Set(clips.map(c=>c.id));
  const slider=model.rig.sliders?.find(s=>ids.has(s.clip)&&s.mix!==0);
  if(slider)throw bakeIssue(field,label+'由滑块 '+slider.id+' 驱动','请将滑块切换转为主轴或动作层直接键');
  const layers=(a.layers??[]).filter(l=>l.enabled&&l.weight&&ids.has(l.clip));
  if(!layers.length&&!used(master)&&kind==='order')
    throw bakeIssue(field,'主轴没有可合入的绘序键','请启用带绘序键的动作层，或去掉 bake.orders');
  const pose=parameter?{[parameter]:model.pose[parameter]}:{};
  return {...model,pose,animation:{...master,clips,layers}};
}

function cuts(source,{id,field,label,extraCuts}){
  const end=source.animation.duration,times=new Set([0,end]);
  if(!Number.isFinite(Math.fround(end))||Math.fround(end)<=0)
    throw bakeIssue(field,'主轴时长不能用 Spine 单精度时钟表示','请检查主轴时长及时间单位');
  function add(t){
    if(t<0||t>end)return;
    times.add(t);
    if(times.size>maxCuts)throw bakeIssue(field,label+'超过 '+maxCuts+' 个切换时刻','请缩短时段或减少循环次数');
  }
  boundaries(source,0,end,add,{[field]:new Set([id])});
  extraCuts?.(times,add);
  return [...times].sort((a,b)=>a-b);
}

// Reverse steps keep their old value at the anchor. A native sequence
// also has a nominal frame time: keep the new drawing visible on that frame.
function append(keys,time,value,plan,stats,end){
  const {label,field,clock,snapSteps}=plan;
  const rounded=Math.fround(time),next=rounded<time?neighbor32(time,1):rounded;
  const frame=plan.nominal?.get(time);
  const tick=frame!==undefined&&next>frame?frameTime(frame):next;
  if(!Number.isFinite(tick)||tick<=keys.at(-1)[0])
    throw bakeIssue(field,'单精度时钟无法分离 '+time+' 秒附近的两次'+label+'切换','请拉开'+label+'切换时间，不能丢弃中间状态');
  if(tick>end)throw bakeIssue(field,label+' 在 '+time+' 秒的切换会超出主轴末帧 '+end+' 秒',
    '请延长主轴或将末帧切换提前至可表示的单精度时刻');
  if(tick!==time){
    const direction=tick<time?'提前':'延迟';
    if(!snapSteps)throw bakeIssue('snapSteps',label+'切换 '+time+' 秒需要'+direction+'到单精度时刻 '+tick,
      '可显式设 bake.snapSteps:true 后核对'+label+'偏移与事件');
    stats.snapped++;
    if(tick<time)stats.earlier++;
    const shift=Math.abs(tick-time);
    if(shift>stats.maxShift)Object.assign(stats,{maxShift:shift,sourceTime:time,snappedTime:tick});
  }
  clock.checkSwitch(time,tick,plan);
  keys.push([tick,value,'step']);
}

export function switchKeys(source,plan){
  const {field,label,read,same=Object.is}=plan;
  const times=cuts(source,plan),end=source.animation.duration;
  const stats={snapped:0,earlier:0,maxShift:0,checks:0};
  const at=t=>{stats.checks++;return read(t);};
  let previous=0,current=at(0);
  const keys=[[0,current,'step']];
  function visit(t){
    if(t===previous)return;
    const next=at(t);
    if(!same(current,next)){
      const start=crossing(previous,t,u=>same(at(u),current));
      if(!same(at(start),next))
        throw bakeIssue(field,label+' '+start+' 秒存在无法分离的中间状态','请错开关键帧和图层切换');
      append(keys,start,next,plan,stats,end);
      current=next;
    }
    previous=t;
  }
  // Inspect the value at each cut and inside each open interval. This also
  // captures a single different pose exactly on a loop seam.
  for(let i=1;i<times.length;i++){
    visit(previous+(times[i]-previous)/2);
    visit(times[i]);
  }
  if(keys.at(-1)[0]<Math.fround(end))keys.push([end,current,'step']);
  else if(keys.at(-1)[0]<end)keys.at(-1)[0]=end;
  return {keys,stats};
}
