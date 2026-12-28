import {fields} from './ai-cues.mjs';
import {recordingPlan,repairPlan} from './performance-take.mjs';
import {dialoguePlan} from './performance-dialogue.mjs';

export const performanceHelp={
  usage:'ai 角色.svgrig.json do 请求.json [--brief] [--out 新稿.svgrig.json] [--html 新稿.html] [--sheet 校样.png]',
  input:'file 相对请求文件，内联和 - 相对当前目录。浏览器用 recording.frames、mouth.cues、voice.data 直接传值。WAV 单独使用时提取开口包络，同时提供口形时间表时共用动作片段。',
  timing:'秒。录制 from/to 相对首帧，start 指主轴位置。默认只叠匹配的面部参数，可明确填 channels、tolerance 或 extend:true。mouth 支持时间表、Rhubarb 和原生口形。',
  repair:'用 ai take 看场记。已回编工程单独用 performance.repair，from/to 是主轴锚点。channels 桥接，或用 face、values 指定目标。',
  pendulums:{use:'只修转头，保留原发梢惯性。drivePendulums 默认为 true。设 false 后，参数摆链受力时跳过这个修补层。仍须复核骨物理和画面。',
    example:{performance:{repair:{from:.2,to:.55,channels:['yaw'],drivePendulums:false}}}},
  examples:[
    {performance:{recording:{file:'take.json',tolerance:.01},mouth:{file:'line.csv',duration:2}},cues:[{at:.7,face:{blink:1}}]},
    {performance:{voice:{file:'line.wav'},mouth:{file:'line.tsv'}},expect:[{at:.5,values:{open:.8}}]}
  ]
};

export function planPerformance(model,spec,emit){
  fields(spec,['recording','mouth','voice','repair'],'performance');
  if(!Object.keys(spec).length)throw Error('请提供录制、口形或原声');
  const summary={};
  if(spec.recording!==undefined||spec.repair!==undefined){
    const kind=spec.repair===undefined?'recording':'repair',at='performance.'+kind;
    try{
      if(kind==='repair'&&Object.keys(spec).length>1)throw Error('请先回编原表演，再单独返修主轴');
      const plan=kind==='repair'?repairPlan:recordingPlan;
      const result=plan(model,spec[kind]),{clip,layer}=result;
      if(model.animation.layers?.some(l=>l.id===clip.id))throw Error('录制层 ID 已占用 '+clip.id);
      emit(clip,at);
      if(layer.end>model.animation.duration){
        emit({op:'motion-settings',duration:layer.end},at);
        model={...model,animation:{...model.animation,duration:layer.end}};
      }
      emit(layer,at);
      summary[kind]=result.summary;
    }catch(error){error.at??=at;throw error;}
  }
  if(spec.mouth!==undefined||spec.voice!==undefined){
    try{dialoguePlan(model,spec,emit,summary);}
    catch(error){error.at??=spec.mouth===undefined?'performance.voice':'performance.mouth';throw error;}
  }
  return summary;
}
