import {channelId} from './parameter-id.mjs';

// Suggested Studio names are only used if a document has no exact ID or explicit mapping.
const angle=[-30,30],body=[-10,10],direction=[-1,1],unit=[0,1];
export const cubismParameters={
  ParamAngleX:['头部左右',angle,['yaw']],ParamAngleY:['头部俯仰',angle,['pitch'],true],
  ParamAngleZ:['头部倾斜',angle,['roll'],true],
  ParamEyeLOpen:['左眼开度',unit,['blinkL','blink'],true,1],ParamEyeROpen:['右眼开度',unit,['blinkR','blink'],true,1],
  ParamEyeLSmile:['左眼微笑',unit,['smileL']],ParamEyeRSmile:['右眼微笑',unit,['smileR']],
  ParamEyeBallX:['视线左右',direction,['gazeX','gaze']],ParamEyeBallY:['视线上下',direction,['gazeY'],true],
  ParamBrowLY:['左眉高度',direction,['browL']],ParamBrowRY:['右眉高度',direction,['browR']],
  ParamBrowLAngle:['左眉角度',direction,[]],ParamBrowRAngle:['右眉角度',direction,[]],
  ParamBrowLForm:['左眉形状',direction,[]],ParamBrowRForm:['右眉形状',direction,[]],
  ParamMouthForm:['嘴形',direction,['mouthForm','smile','joy']],ParamMouthOpenY:['张嘴',unit,['open','mouth']],
  ParamCheek:['脸红',unit,['blush']],ParamBodyAngleX:['身体左右',body,['bodyX']],
  ParamBodyAngleY:['身体俯仰',body,['bodyY'],true],ParamBodyAngleZ:['身体倾斜',body,['bodyZ'],true],
  ParamBreath:['呼吸',unit,['breath']]
};

export function mapParameter(parameters,id,options){
  if(typeof id!=='string'||!id)throw Error('缺少参数 ID');
  const entry=Object.hasOwn(options.map??{},id)?options.map[id]:undefined;
  if(entry===false)return null;
  const standard=Object.hasOwn(cubismParameters,id)?cubismParameters[id]:null;
  const matched=channelId(parameters,id);
  const alias=options.auto!==false&&!matched&&!entry?standard?.[2].map(s=>channelId(parameters,s)).find(Boolean):null;
  const config=typeof entry==='string'?{target:entry}:entry??{};
  const name=config.target??alias??matched??id;
  if(!Object.hasOwn(parameters,name))throw Error('需要绑定到本工程参数');
  if(options.stableChannels&&config.target==null&&!alias&&!matched&&parameters[name].channel)
    throw Error('同名参数属于其他通道 '+parameters[name].channel+'，请显式指定 map');
  const p=parameters[name],range=config.source??options.ranges?.[id]??(alias||options.normalize?standard?.[1]:null);
  let gain=1,origin=0;
  if(range){
    const target=config.range??[p.min,p.max];
    if(![range,target].every(a=>Array.isArray(a)&&a.length===2&&a.every(Number.isFinite)&&a[1]!==a[0]))throw Error('映射范围无效');
    const [a,b]=(config.invert??(!!alias&&standard[3]))?[target[1],target[0]]:target;
    gain=(b-a)/(range[1]-range[0]);origin=a-gain*range[0];
  }
  if(config.gain!=null)gain=config.gain;
  if(config.offset!=null)origin=config.offset;
  if(![gain,origin].every(Number.isFinite)||!gain)throw Error('增益或偏移无效');
  return {name,p,gain,origin,automatic:!!alias};
}
