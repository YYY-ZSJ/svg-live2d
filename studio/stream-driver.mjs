import {cameraInput,microphoneInput} from './stream-devices.mjs';
import {faceTracker} from './face-tracking.mjs';
import {openLink,testPattern} from './stream-link.mjs';

const now=()=>performance.now()/1000;

export function streamDriver(parameters,onStatus){
  let tracker,source='idle',camera,mic,link,calibratedInput;
  const counts={cameraFrames:0,faceFrames:0,micReads:0,audible:0,packets:0,connections:0,tracked:0,voiced:0,both:0};
  const state={camera:'off',mic:'off',link:'off'};
  function map(targets,links=[]){
    if(tracker)tracker.remap(targets,links);
    else if(links.length||Object.values(targets).some(Boolean))tracker=faceTracker(parameters,{map:targets,links});
  }
  function changed(id,status,detail){
    state[id]=status;
    onStatus(id,status,detail);
  }
  function disconnect(){
    camera?.stop();link?.stop();camera=link=null;
    source='idle';tracker?.disconnectFace();if(!mic)tracker?.disconnectVoice();
  }
  function select(id){
    disconnect();source=id;
    if(calibratedInput!==id)tracker?.resetCalibration();
    calibratedInput=id;
  }
  function stop(){
    disconnect();mic?.stop();mic=null;tracker?.disconnectVoice();
  }
  function sample(value,time){
    tracker?.updateFace(value,time);
    if(!mic)tracker?.updateVoice(value.level,time);
  }
  function connect(port){
    select('link');
    link=openLink(port,v=>{
      counts.packets++;sample(v,now());
    },(status,detail)=>{
      if(status==='on')counts.connections++;
      if(status==='off'||status==='error')source='idle';
      changed('link',status,detail);
    });
  }
  function video(files,worker){
    select('camera');
    camera=cameraInput(files,worker,face=>{
      counts.cameraFrames++;
      if(face){counts.faceFrames++;tracker?.updateFace(face,now());}
    },(status,detail)=>{
      if(['error','off','disconnected'].includes(status)){
        camera=null;source='idle';tracker?.disconnectFace();
      }
      changed('camera',status,detail);
    });
  }
  function audio(){
    if(mic){mic.stop();return;}
    mic=microphoneInput(level=>{
      counts.micReads++;
      if(level>0)counts.audible++;
      tracker?.updateVoice(level,now());
    },(status,detail)=>{
      if(['error','off','disconnected'].includes(status)){
        mic=null;tracker?.disconnectVoice();
      }
      changed('mic',status,detail);
    });
  }
  function frame(time,options){
    if(source==='demo')sample(testPattern(time),time);
    if(!tracker)return {pose:{},level:0};
    const out=tracker.frame(time,options);
    if(out.hasFace)counts.tracked++;
    if(out.hasSound)counts.voiced++;
    if(out.hasSound&&out.hasFace)counts.both++;
    return out;
  }
  return {map,connect,video,audio,frame,disconnect,stop,
    demo(){select('demo');},
    calibrate(){tracker?.calibrate();},
    stats(){return {...state,...counts,source,channels:tracker?.channels??0};},
    get source(){return source;}};
}
