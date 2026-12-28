import {checkBonePhysics,physicsDefaults} from './bone-physics.mjs';
import {defaultStepRate,retentionRate} from './bone-physics-step.mjs';
import {externalId} from './interop-spine-tracks.mjs';

const axes={x:'xMix',y:'yMix',rotate:'angleMix',scaleX:'scaleXMix',shearX:'shearMix'};
export const fields={inertia:'inertia',strength:'stiffness',damping:'retention',mass:'mass',wind:'wind',gravity:'gravity',mix:'mix'};
const defaults={inertia:1,strength:100,damping:1,mass:1,wind:0,gravity:0,mix:1};
const defaultLimit=5000;
export const referenceSize=100;
export const forceScale=(key,scale)=>key==='wind'||key==='gravity'?scale:1;
export const physicsNotice='骨物理采用 Studio 独立步进，骨端姿态与外部求解器有差异。请用 4.2.121 复核，4.2.22 读取器会忽略骨物理';

export function readSpinePhysics(source,bones,{data}){
  const {bone,name,fps=defaultStepRate,limit=defaultLimit}=source;
  const scale=data.skeleton.referenceScale??referenceSize;
  if(!bones.has(bone))throw Error('物理目标骨不存在');
  if(!Number.isFinite(scale)||scale<=0)throw Error('参考尺寸无效');
  const rule={type:'physics',id:externalId('SpinePhysics',name),bone,solver:'steps',rate:fps,speedLimit:limit};
  const globals=[];
  for(const [key,ch] of Object.entries(axes))rule[ch]=source[key]??0;
  for(const [key,ch] of Object.entries(fields)){
    const v=source[key]??defaults[key],global=source[key+'Global']??false;
    if(!Number.isFinite(v)||typeof global!=='boolean')throw Error(key+' 参数或全局标记无效');
    rule[ch]=v*forceScale(key,scale);
    if(global)globals.push(key);
  }
  if(rule.mix<0||rule.mix>1)throw Error('物理混合超出范围');
  checkBonePhysics(rule);
  return {rule,physics:{scale,globals}};
}

export function coefficients(c){
  const {frequency=physicsDefaults.frequency,damping=physicsDefaults.damping,mass=1}=c;
  const omega=2*Math.PI*frequency;
  return {stiffness:omega**2,retention:Math.exp(-2*damping*omega/(Math.sqrt(mass)*retentionRate))};
}

export function writeSpinePhysics(rule,bones,{meta,original},losses){
  if(!bones.has(rule.bone))throw Error('物理目标骨不存在');
  const scale=meta?.referenceScale??referenceSize,globals=original?.globals??[];
  const c={...physicsDefaults,mix:1,...rule};
  if(c.solver!=='steps'){
    Object.assign(c,coefficients(c));
    losses.push(c.id+' 已按频率和阻尼近似换算刚度、速度保留率，建议复核或烘焙');
  }
  if(c.tip||c.scaleYMix||c.limit||c.resetDistance||c.initial==='cycle')
    losses.push(c.id+' 的自定义跟随点、纵向伸缩、偏移半径、瞬移或预热仅在 Studio 生效');
  if(c.space&&c.space!=='world'&&(c.forceX||c.forceY))
    losses.push(c.id+' 的骨空间附加力需要烘焙，保留了世界风与重力');
  const entry={bone:c.bone,fps:c.rate??defaultStepRate,limit:c.speedLimit??defaultLimit};
  for(const [key,ch] of Object.entries(axes))entry[key]=c[ch];
  for(const [key,ch] of Object.entries(fields)){
    entry[key]=c[ch]/forceScale(key,scale);
    if(globals.includes(key))entry[key+'Global']=true;
  }
  if(!c.space||c.space==='world'){
    entry.wind+=c.forceX/scale;entry.gravity+=c.forceY/scale;
  }
  return {entry,physics:{scale,globals}};
}
