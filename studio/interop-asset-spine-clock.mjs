import {evaluateFrames} from './capture-timeline.mjs';
import {deformLayout,packOffsets,deviation} from './deform-bake-keys.mjs';
import {propertySampler} from './property-sampler.mjs';
import {neighbor32} from './interop-spine-tracks.mjs';
import {bakeIssue,eventOccurrences} from './interop-asset-bake-plan.mjs';
import {neighbor64} from './bake-grid.mjs';

export {neighbor64};

// A moved cut may only affect samples between its original and encoded
// times. Map the whole interval, including the side after the half-ULP.
export function shiftedClock(){
  const shifted=new Map();
  const floor=t=>Math.fround(t)>t?neighbor32(t,-1):Math.fround(t);
  function add(at,tick){
    const low=floor(at);
    if(shifted.has(low))return false;
    shifted.set(low,{at,tick});
    return true;
  }
  function outputTime(t){
    const jump=shifted.get(floor(t));
    if(jump&&t>=jump.at&&t<jump.tick)return jump.tick;
    if(jump&&t<jump.at&&t>=jump.tick)return neighbor64(jump.tick,-1);
    return t;
  }
  return {add,outputTime};
}

function* switchFrames(changes){
  for(const [tick,{source,label,field}] of [...changes].sort(([a],[b])=>a-b)){
    if(source>0&&tick>0)yield {time:neighbor64(source,-1),out:neighbor64(tick,-1),label,field,source,side:'前'};
    yield {time:source,out:tick,label,field,source,side:'时'};
  }
}

// Independent clocks may each pass their own tolerance while a short-lived
// combination of mesh and drawing disappears. Check both sides together.
function checkDeforms(model,changes,rows,tolerance){
  const {duration}=model.animation,report={switchChecks:0,switchMaxError:0};
  const layout=deformLayout(model,{from:0,to:duration,deforms:rows.map(r=>r.target)});
  const maxScalars=8*1024*1024;
  if(changes.size*2*layout.width>maxScalars)
    throw bakeIssue('deforms','切换前后的修形校验超过 '+maxScalars+' 个标量','请缩短时段或减少同时选中的网格');
  const replay=propertySampler({...model,animation:{duration,tracks:{},propertyTracks:rows}});
  for(const frame of evaluateFrames(model,switchFrames(changes),{deforms:true})){
    const original=packOffsets(layout,frame.deforms),actual=packOffsets(layout,replay(frame.out).deforms);
    report.switchChecks++;
    for(const mesh of layout.meshes){
      const error=deviation(mesh,actual,original);
      if(!(error<=tolerance))throw bakeIssue(frame.field,frame.label+' '+frame.source+' 秒切换'+frame.side+
        '的修形 '+mesh.target+' 误差 '+error+' 超过 '+tolerance,'请错开切换与修形阶跃，或让两者在主轴同一时刻生效');
      report.switchMaxError=Math.max(report.switchMaxError,error);
    }
  }
  return report;
}

// Only points inside the two adjacent representable ticks around an authored
// cut may move. Outside these intervals the ordinary double clock stays strict.
export function stepClock(model,events){
  const edges=new Map(),report={snapped:0,maxShift:0};
  const hits=new Map(),changes=new Map(events?.changes);
  // Explicitly baked events participate in the before/after mesh check.
  // Otherwise preserve the original guard for events left on source clips.
  if(!events)for(const event of eventOccurrences(model)){
    const tick=Math.fround(event.at),list=hits.get(tick)??[];
    list.push(event);hits.set(tick,list);
  }
  function onCut(time){
    const tick=Math.fround(time);
    const lo=tick<=time?tick:neighbor32(time,-1),hi=tick>time?tick:neighbor32(time,1);
    for(const edge of [lo,hi]){
      const conflict=hits.get(edge)?.find(e=>e.at===time?tick!==time:e.at>=lo&&e.at<=hi);
      if(conflict)throw bakeIssue('snapSteps','切换时刻 '+time+' 与事件 '+conflict.name+' @ '+conflict.at+' 共用单精度间隔',
        '请分开事件和修形切换后再导出');
      edges.set(edge,[lo,hi]);
    }
    if(tick===time)return;
    report.snapped++;
    const delta=Math.abs(tick-time);
    if(delta>report.maxShift)Object.assign(report,{maxShift:delta,sourceTime:time,snappedTime:tick});
  }
  function range(time){
    const pair=edges.get(Math.fround(time));
    if(pair&&pair[0]<=time&&time<=pair[1])return pair;
  }
  // Refuse to merge, split or cross another switch or event when moving
  // to either of the two float ticks adjacent to the original change.
  function checkSwitch(source,tick,{field,label,isolated}){
    for(const edge of [tick,neighbor32(tick,tick<source?1:-1)]){
      const crossed=t=>Math.sign(t-source)!==Math.sign(edge-tick);
      const prior=changes.get(edge);
      if(isolated){
        const near=t=>t!==source&&t>neighbor32(tick,-1)&&t<tick;
        const other=prior&&near(prior.source)?prior.label:hits.get(edge)?.find(e=>near(e.at))?.name;
        if(other)throw bakeIssue(field,label+' 在 '+source+' 秒的急转与 '+other+' 共用单精度间隔',
          '请将事件或其他切换移到急转间隔之外');
      }
      if(prior&&crossed(prior.source))throw bakeIssue(field,label+' '+source+' 秒与'+prior.label+' '+prior.source+' 秒的先后在单精度下改变',
        '请分开两个切换，或在主轴同一时刻切换');
      const conflict=hits.get(edge)?.find(e=>crossed(e.at));
      if(conflict)throw bakeIssue(field,label+'切换 '+source+' 与事件 '+conflict.name+' @ '+conflict.at+' 的先后在单精度下改变',
        '请分开事件和'+label+'切换后再导出');
    }
    changes.set(tick,{source,label,field});
  }
  return {onCut,range,checkSwitch,report,switches:()=>switchFrames(changes),
    shared:(source,tick)=>changes.get(tick)?.source===source,
    verify:(rows,tolerance)=>changes.size?checkDeforms(model,changes,rows,tolerance):{}};
}
