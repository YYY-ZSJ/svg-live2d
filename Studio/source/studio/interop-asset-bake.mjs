import {bakeGrid,bakeProbes} from './bake-grid.mjs';
import {evaluateFrames} from './capture-timeline.mjs';
import {recordedClip} from './motion-bake.mjs';
import {sampleAuthoredMotion} from './motion-runtime.mjs';
import {blankProject} from './project-settings.mjs';
import {documentSession} from './model.mjs';
import {readCubismMotion} from './interop-cubism-motion.mjs';
import {writeCubismMotion} from './interop-cubism-export.mjs';
import {bakeIssue,bakeMapping,bakePlan} from './interop-asset-bake-plan.mjs';

const format='cubism-motion3';
const refinementLimit=10,extraSamples=4096;

function sample(model,plan,frame){
  const pose=Object.create(null);
  for(const id of plan.channels){
    const p=model.rig.parameters[id];
    pose[id]=frame.pose[id]??p.default??Math.min(p.max,Math.max(0,p.min));
  }
  return {time:frame.time,hold:frame.hold,pose};
}

function encode(model,options,plan,mapping,frames){
  const clip=recordedClip({...model,animation:{clips:[]}},{...plan,id:'mixed',frames});
  const channels=structuredClone(mapping.channels);
  for(const [id,rule] of Object.entries(channels))if(rule.partner)rule.partner.keys=clip.tracks[id];
  clip.mix={source:format,channels,fadeIn:0,fadeOut:0,fps:plan.fps,loop:plan.loop};
  clip.events=plan.events;
  // Keep the original clip table for slider dependencies, even if a clip is already named mixed.
  return writeCubismMotion(model,format,options,undefined,clip);
}

// Reopen the emitted JSON on a clean parameter rig. Reapplying the source's
// own drivers or physical solvers would count their contribution twice.
function reopen(model,data,inverse){
  const probe=blankProject('参数回读',1,1);
  probe.rig.parameters=structuredClone(model.rig.parameters);
  probe.pose={...model.pose};
  probe.animation.duration=data.Meta.Duration;
  const session=documentSession(probe);
  const stored=JSON.parse(JSON.stringify(data));
  const {report,command}=readCubismMotion(probe,format,stored,{layer:'check',map:inverse});
  if(report.losses.length)throw bakeIssue('channels','参数回读失败 '+report.losses[0],'检查重名、映射或量程');
  session.dispatch(command);
  return probe;
}

function compare(model,target,plan,frames){
  const peak={maxError:0,checks:0},refine=new Map();
  for(const frame of evaluateFrames(model,bakeProbes(frames))){
    const {time,left}=frame;
    const original=sample(model,plan,frame).pose;
    const actual=sampleAuthoredMotion(target,time-plan.from);
    peak.checks++;
    let error=0;
    for(const id of plan.channels){
      const difference=Math.abs(actual[id]-original[id]);
      if(!Number.isFinite(difference))throw bakeIssue('channels','无法回读参数 '+id);
      error=Math.max(error,difference);
      if(difference>peak.maxError)Object.assign(peak,{maxError:difference,channel:id,time});
    }
    if(error<=plan.tolerance||left===undefined||frames[left].hold)continue;
    if(error>(refine.get(left)?.error??0))refine.set(left,{error,time,pose:original});
  }
  return {peak,refine};
}

export function exportMixedMotion(model,options){
  const plan=bakePlan(model,options),mapping=bakeMapping(model,plan,options.map);
  const frames=Array.from(evaluateFrames(model,bakeGrid(model,plan)),frame=>sample(model,plan,frame));
  const originalCount=frames.length;
  const limit=Math.min(plan.maxSamples,originalCount+extraSamples);
  let firstError;
  for(let pass=0;pass<=refinementLimit;pass++){
    const output=encode(model,options,plan,mapping,frames);
    const target=reopen(model,output.data,mapping.inverse);
    const {peak,refine}=compare(model,target,plan,frames);
    firstError??=peak.maxError;
    if(peak.maxError<=plan.tolerance){
      const {from,to,fps,loop,tolerance,channels,events}=plan;
      output.report.losses.push(...plan.losses);
      output.report.bake={from,to,fps,loop,tolerance,channels:channels.length,events:events.length,
        samples:frames.length,added:frames.length-originalCount,firstError,...peak};
      return output;
    }
    if(!refine.size||frames.length+refine.size>limit||pass===refinementLimit)
      throw bakeIssue('tolerance',peak.channel+' 在主轴 '+peak.time+' 秒的回读误差 '+peak.maxError+' 超过 '+plan.tolerance,
        '请缩短 from、to，检查阶跃和目标精度或调整 tolerance。未写文件');
    for(const point of refine.values())frames.push(point);
    frames.sort((a,b)=>a.time-b.time);
  }
}
