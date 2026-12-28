import {sourceGuides} from './skeleton-path-source.mjs';
import {bindSlots} from './modeling-outfits.mjs';
import {bakeGrid} from './bake-grid.mjs';
import {animatedSkeleton} from './animated-skeleton.mjs';
import {bindSliders} from './animation-slider.mjs';
import {physicsTimeline} from './dynamics.mjs';
import {poseEvaluator,sampleAuthoredMotion} from './motion-runtime.mjs';
import {propertySampler} from './property-tracks.mjs';

export function checkCaptureRange(model,from,to,fps){
  if(![from,to,fps].every(Number.isFinite)||from<0||to<=from||to>model.animation.duration||fps<=0||fps>240)
    throw Error('请指定主轴内的烘焙范围与 0 到 240 之间的正帧率');
}

export function* timelineSamples(model,{from=0,to=model.animation.duration,fps=30,bones=[],springs=[],protectChanges=false,channels=[],extraBoundaries,includeDeform=false},guides){
  checkCaptureRange(model,from,to,fps);
  const grid=bakeGrid(model,{from,to,fps,protectChanges,channels,bones,extraBoundaries,includeDeform});
  yield* evaluateFrames(model,grid,{bones,springs},guides);
}

export function* evaluateFrames(model,frames,{bones=[],springs=[],slots,slotDetails=false,deforms=false,sliders:sliderIds=[]}={},guides){
  for(const id of sliderIds)if(!model.rig.sliders?.some(s=>s.id===id))throw Error('滑块不存在 '+id);
  const evaluate=poseEvaluator(model),sliders=bindSliders(model);
  const physical=springs.length?physicsTimeline(model):null;
  const slotPose=slots?.size?bindSlots({...model.rig,slots:model.rig.slots.filter(s=>slots.has(s.id))}):null;
  const solve=bones.length?animatedSkeleton(model,guides??sourceGuides(model)):null,properties=propertySampler(model);
  for(const frame of frames){
    const {time}=frame,context={time,animation:true};
    const pose=evaluate(sampleAuthoredMotion(model,time),context);
    const data={...frame,pose},sample=sliders(pose,context);
    if(sliderIds.length)data.sliders=Object.fromEntries(sliderIds.map(id=>[id,sample.sliders[id]]));
    if(solve||slotPose||deforms){
      const props=properties(time,sample.live);
      if(deforms)data.deforms=props.deforms;
      if(solve)data.skeleton=solve(pose,props,sample);
      if(slotPose){
        const state=slotPose(pose,props.slots,time);
        data.slots=state.slots;
        if(slotDetails)data.slotDetails=state.slotDetails;
      }
      if(props.projection)data.projection=props.projection;
    }
    if(physical)data.physics=Object.fromEntries(physical.sample(pose,sample).map(s=>[s.id,s.offset]));
    yield data;
  }
}

export function captureTimeline(model,options,guides){
  return Array.from(timelineSamples(model,options,guides),({skeleton,...frame})=>{
    if(skeleton)frame.bones=Object.fromEntries(skeleton.solvedWorld);
    return frame;
  });
}
