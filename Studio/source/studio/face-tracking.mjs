import {faceMapping,faceNames,faceRoutes,routeValue} from './face-response.mjs';
export {faceMapping,faceNames};

const clamp=(x,low=0,high=1)=>Math.min(high,Math.max(low,x));
const axis=(x,range,dead)=>Math.sign(x)*clamp((Math.abs(x)-dead)/(range-dead));
const maxAge=.24,calibrationTimeout=5;

function canonical(sample){
  const out={};
  for(const key of Object.keys(faceNames)){
    const n=sample[key];
    if(Number.isFinite(n))out[key]=clamp(n,key==='yaw'||key==='pitch'||key==='roll'?-180:-1,key==='yaw'||key==='pitch'||key==='roll'?180:1);
  }
  return Object.keys(out).length?out:null;
}

function median(samples){
  const result={};
  for(const key of Object.keys(faceNames)){
    const list=samples.map(s=>s[key]).filter(Number.isFinite).sort((a,b)=>a-b);
    if(list.length)result[key]=list[Math.floor(list.length/2)];
  }
  return result;
}

function normalized(face,zero,mirror){
  const diff=name=>(face[name]??zero[name]??0)-(zero[name]??0);
  const eyelid=key=>clamp((diff(key)-.04)/Math.max(.18,.78-(zero[key]??0)));
  const left=eyelid('blinkL'),right=eyelid('blinkR'),both=eyelid('blink');
  const d=mirror?-1:1;
  return {
    yaw:d*axis(diff('yaw'),30,.7),pitch:axis(diff('pitch'),30,.65),roll:d*axis(diff('roll'),30,.6),
    gazeX:d*axis(diff('gazeX'),1,.035),gazeY:axis(diff('gazeY'),1,.035),
    blink:Math.max(both,(left+right)/2),blinkL:Math.max(both,mirror?left:right),blinkR:Math.max(both,mirror?right:left),
    mouth:clamp((diff('mouth')-.025)*1.8),smile:clamp(1.35*diff('smile')),
    wide:clamp(1.5*diff('wide')),round:clamp(1.6*diff('round')),closed:clamp(diff('closed')),
    brow:axis(diff('brow'),.75,.08)
  };
}

export function faceTracker(parameters,options={}){
  let map=faceMapping(parameters,options.map);
  let routes=faceRoutes(parameters,map,options.links);
  if(!routes.size)throw Error('模型没有可驱动的面部参数，请配置映射');
  let neutral={},centering=null,face=null,sound=0,faceTime=-Infinity,soundTime=-Infinity,previous;
  const filtered={};
  function updateFace(value,time){
    if(!Number.isFinite(time)||time<faceTime)return false;
    const frame=value&&canonical(value);if(!frame)return false;
    faceTime=time;face=frame;
    if(centering){
      if(centering.start==null)centering.start=time;
      if((frame.blink??0)<.4&&(frame.blinkL??0)<.4&&(frame.blinkR??0)<.4){
        centering.frames.push(frame);
        if(centering.frames.length>=16||centering.frames.length>=4&&time-centering.start>.48){
          neutral=median(centering.frames);centering=null;
        }
      }
    }
    return true;
  }
  function updateVoice(value,time){
    if(!Number.isFinite(value)||!Number.isFinite(time)||time<soundTime)return false;
    sound=clamp(value);soundTime=time;return true;
  }
  function frame(time,{mirror=true,smoothing=.055,volume=1}={}){
    if(![time,smoothing,volume].every(Number.isFinite)||smoothing<0||volume<0)throw Error('面捕时间或滤波设置无效');
    const calibrationExpired=centering?.start!=null&&time-centering.start>=calibrationTimeout;
    if(calibrationExpired)centering=null;
    const dt=previous==null?0:Math.max(0,time-previous);previous=time;
    const hasFace=!!face&&time-faceTime<maxAge,hasSound=time-soundTime<maxAge;
    const values=normalized(hasFace&&!centering?face:{},neutral,mirror);
    values.mouth=Math.max(values.mouth,hasSound?clamp(sound*volume):0);
    const pose={};
    for(const [k,targets] of routes){
      const connected=hasFace||k==='mouth'&&hasSound;
      const smooth=connected?(/blink/.test(k)?Math.min(.017,smoothing):smoothing):.145;
      const next=values[k],last=filtered[k]??0;
      const response=smooth===0?1:1-Math.exp(-dt/smooth);
      filtered[k]=last+(next-last)*response;
      for(const route of targets)pose[route.target]=routeValue(route,filtered[k]);
    }
    return {pose,inputs:{...filtered},hasFace,hasSound,level:hasSound?sound:0,calibrating:!!centering,calibrationExpired};
  }
  return {get map(){return {...map};},get channels(){return routes.size;},frame,updateVoice,updateFace,
    remap(targets,links){
      const next=faceMapping(parameters,targets);
      routes=faceRoutes(parameters,next,links);
      map=next;
      for(const key of Object.keys(filtered))if(!routes.has(key))delete filtered[key];
    },
    calibrate(){centering={frames:[],start:previous};},
    resetCalibration(){centering=null;neutral={};},
    disconnectFace(){face=null;faceTime=-Infinity;centering=null;},
    disconnectVoice(){sound=0;soundTime=-Infinity;}
  };
}
