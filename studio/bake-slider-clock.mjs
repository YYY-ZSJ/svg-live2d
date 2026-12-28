import {boundaries,crossing,neighbor64} from './bake-grid.mjs';
import {bindSliders} from './animation-slider.mjs';
import {poseEvaluator,sampleAuthoredMotion} from './motion-runtime.mjs';
import {staticSlider} from './bake-bone-scope.mjs';

const maxProbes=262144,maxCachedControls=16384;

function localKeys(rig,clip,slider){
  const keys=new Map();
  for(const t of slider.window??[0,clip.duration])keys.set(t,false);
  boundaries({rig,animation:clip},0,clip.duration,(t,cut)=>keys.set(t,keys.get(t)||cut),{includeDeform:true});
  return [...keys].sort(([a],[b])=>a-b);
}

function within(keys,low,high,visit){
  let i=0,j=keys.length;
  while(i<j){
    const mid=(i+j)>>>1;
    if(keys[mid][0]<low)i=mid+1;else j=mid;
  }
  for(;i<keys.length&&keys[i][0]<=high;i++)visit(...keys[i]);
}

// Arrival at a local key and departure from it can be separate master
// times. Keep both ends of a plateau. The two sides can be adjacent
// doubles when a reversed control rounds to the same local key twice.
function mark(a,b,x,y,key,read,add,cut){
  const before=x<y?t=>read(t)<key:t=>read(t)>key;
  const first=x===key?a:crossing(a,b,before);
  if(x!==key)add(first,cut);
  if(y===key||read(first)!==key)return;
  const last=read(neighbor64(first,1))!==key?first:neighbor64(crossing(first,b,t=>read(t)===key),-1);
  if(x===key||last>first)add(last,cut,x!==key&&last-first<=16*Number.EPSILON*Math.max(1,last));
}

function intervals(marks,add,read,visit){
  const edges=[...marks].sort(([a],[b])=>a-b);
  let last,value;
  for(let i=1;i<edges.length;i++){
    const [start,left]=edges[i-1],[end,right]=edges[i];
    const a=left?neighbor64(start,1):start,b=right?neighbor64(end,-1):end;
    if(a>=b)continue;
    const put=(t,cut,tie)=>{
      if(left&&t===a||right&&t===b)return;
      add(t,cut,tie);
    };
    // Check quarter intervals. A return stroke can pass a local step
    // twice between two ordinary sampling times.
    let u=a,x=last===a?value:read(a);
    for(let q=1;q<=4;q++){
      const v=q===4?b:a+(b-a)*(q/4);
      if(u>=v)continue;
      const y=read(v);
      if(x!==y)visit(u,v,x,y,put);
      u=v;x=y;
    }
    last=b;value=x;
  }
}

function periods(s,marks,add,at,issue){
  const [a,b]=s.range,phase=t=>(at(t).value-a)/(b-a);
  intervals(marks,add,phase,(start,end,x,y,put)=>{
    const first=Math.ceil(Math.min(x,y)),last=Math.floor(Math.max(x,y));
    if(!Number.isSafeInteger(first)||!Number.isSafeInteger(last)||last-first>maxProbes)
      throw issue('滑块 '+s.id+' 循环次数过多','请扩大输入范围或拆分动作');
    for(let n=first;n<=last;n++)mark(start,end,x,y,n,phase,put,true);
  });
}

// Each evaluation already returns all controls. Reuse common master times
// across dependent clips without retaining a full take of slider states.
function reader(model,controls,report,issue){
  const evaluate=poseEvaluator(model),sliders=bindSliders(model),cache=new Map();
  const reuse=controls.length>1||controls[0].loop;
  const limit=reuse?Math.floor(maxCachedControls/model.rig.sliders.length):0;
  return (s,time)=>{
    const known=cache.get(time);
    if(known)return known[s.id];
    if(++report.boneSliderProbes>maxProbes)
      throw issue('滑块 '+s.id+' 主轴反查超过 '+maxProbes+' 次','请减少循环或把主轴拆成较短区间');
    const context={animation:true,time},pose=evaluate(sampleAuthoredMotion(model,time),context);
    const state=sliders(pose,context).sliders;
    if(cache.size<limit)cache.set(time,state);
    return state[s.id];
  };
}

export function sliderClock(model,{rig,animation},report,issue,floatCuts){
  const controls=rig.sliders;
  if(!controls.length)return;
  const read=reader(model,controls,report,issue),clips=new Map(animation.clips.map(c=>[c.id,c]));
  Object.assign(report,{boneSliders:controls.length,boneSliderKeys:0,boneSliderProbes:0});
  return (marks,add)=>{
    const exact=floatCuts??new Set();
    function put(t,cut,tie){
      // Float32 output already guards an isolated rounding plateau on
      // both sides. A native clip keeps its first and last double.
      if(tie&&floatCuts)return;
      // Entering a representable endpoint and leaving at the very next
      // double is one exact pulse. Keep both times for the replay proof.
      if(floatCuts&&cut&&t>0&&t<animation.duration){
        const prev=neighbor64(t,-1);
        if(prev===Math.fround(prev)&&marks.get(prev))cut=false;
      }
      if(!floatCuts||cut&&!marks.get(t))exact.add(t);
      if(!marks.has(t)||cut&&!marks.get(t))report.boneSliderKeys++;
      add(t,cut);
    }
    for(const s of controls){
      if(staticSlider(s))continue;
      const at=time=>read(s,time);
      if(s.loop)periods(s,marks,put,at,issue);
      const keys=localKeys(rig,clips.get(s.clip),s),local=t=>at(t).local;
      intervals(marks,put,local,(a,b,x,y,schedule)=>{
        within(keys,Math.min(x,y),Math.max(x,y),(key,cut)=>mark(a,b,x,y,key,local,schedule,cut));
      });
    }
    return exact;
  };
}
