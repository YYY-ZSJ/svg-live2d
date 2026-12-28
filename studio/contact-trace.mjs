import {at,invert,unit} from './geometry.mjs';
import {timelineSamples} from './capture-timeline.mjs';
import {checkContact,contactOffset} from './contact-pin.mjs';

export function traceContact(model,options,guides){
  const {from,to,fps,bone}=options;
  return traceContactSamples(options,timelineSamples(model,{from,to,fps,bones:[bone]},guides));
}

export function traceContactSamples(options,samples){
  const {bone,point,reference,axis='xy'}=options;
  if(!Array.isArray(point)||point.length!==2||!point.every(Number.isFinite))throw Error('请填写骨内坐标');
  if(!['x','y','xy'].includes(axis))throw Error('请选择接触方向');
  const frames=[],held=new Map();
  let target=options.target,peak,squares=0,length=0,previous;
  for(const {time,skeleton:s,contactTarget,contactPoint} of samples){
    if(!s.activeBones.has(bone)||reference&&!s.activeBones.has(reference))throw Error('接触骨或参考骨未启用');
    const base=reference?s.world.get(reference):unit,p=contactPoint??at(s.world.get(bone),point);
    target??=at(invert(base),p);
    const anchor=contactTarget??at(base,target),delta=contactOffset(p,anchor,axis),error=Math.hypot(...delta);
    const frame={time,point:p,anchor,error};
    if(!peak||error>peak.error)peak=frame;
    for(const [id,pin] of Object.entries(s.contacts??{})){
      if(pin.weight>=1)held.set(id,Math.max(held.get(id)??0,pin.error));
    }
    if(previous)length+=Math.hypot(delta[0]-previous[0],delta[1]-previous[1]);
    previous=delta;squares+=error*error;frames.push(frame);
  }
  return {target,frames,peak,length,rms:Math.sqrt(squares/frames.length),held};
}

function contactEnvelope(from,to,duration,fade){
  const keys=[[from,1],[to,1]];
  if(fade&&from>0)keys.unshift([Math.max(0,from-fade),0,'smooth']);
  if(to<duration){
    keys.at(-1).push(fade?'smooth':'inverseStep');
    keys.push([fade?Math.min(duration,to+fade):duration,0]);
  }
  return keys;
}

export function pinInterval(model,options,target){
  const {from,to,fps,bone,point,move=bone,reference,axis='xy',fadeFrames=2}=options;
  const {animation:a,rig}=model;
  if(![from,to,fps].every(Number.isFinite)||from<0||to<=from||to>a.duration||fps<=0||
    !Number.isInteger(fadeFrames)||fadeFrames<0)throw Error('请检查接触选区、帧率与过渡帧数');
  const taken=new Set([...(rig.constraints??[]),...(a.propertyTracks??[])].map(r=>r.id));
  let n=1;while(taken.has('pin-'+n))n++;
  const id='pin-'+n;
  const c={id,type:'pin',from:bone,point:point?.slice(),bone:move,axis,target:target?.slice(),mix:0};
  if(reference)c.targetBone=reference;
  checkContact(c,rig.bones);
  const keys=contactEnvelope(from,to,a.duration,fadeFrames/fps);
  return {op:'batch',expectRevision:model.revision,commands:[
    {op:'constraint.set',value:c},
    {op:'property-set',id,value:{kind:'constraint',target:id,channel:'mix',keys}}
  ]};
}
