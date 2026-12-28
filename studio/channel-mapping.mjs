import {unit} from './geometry.mjs';
import {boneChannels,relativeBone,boneWorld,setWorldPose,affineDefaults,shortest} from './skeleton-transform.mjs';

const pair=a=>Array.isArray(a)&&a.length===2&&a.every(Number.isFinite);
export const mixChannel=k=>'map'+k[0].toUpperCase()+k.slice(1)+'Mix';
export const mappingWeights=boneChannels.map(mixChannel);
export const inputSpace=c=>c.inputSpace??c.space??'local';

function worldChannels(matrix,sign){
  return relativeBone({...affineDefaults,angle:0},null,unit,matrix,sign,1);
}

export function checkMappings(c,byId,getRest){
  if(c.mappings===undefined)return;
  if(!Array.isArray(c.mappings)||!c.mappings.length||new Set(c.mappings.map(m=>m.to)).size!==c.mappings.length)
    throw Error('跨通道映射需要不同的输出属性');
  if(!['local','world'].includes(inputSpace(c)))throw Error('输入空间应为 local 或 world');
  for(const m of c.mappings){
    if(![m.from,m.to].every(k=>boneChannels.includes(k))||!pair(m.input)||!pair(m.output)||m.input[0]===m.input[1]||
      !Number.isFinite(m.mix??1)||(m.mix??1)<0||(m.mix??1)>1)throw Error('跨通道输入范围、目标或权重无效');
    if(m.to.startsWith('scale')&&m.output[0]*m.output[1]<=0||m.to==='shear'&&m.output.some(v=>Math.abs(v)>=90))
      throw Error('跨通道映射不可越过奇异坐标系');
    if(m.to.startsWith('scale')&&byId){
      const frame=c.space==='world'?getRest():null;
      const target=frame?worldChannels(frame.world.get(c.bone),frame.signs.get(c.bone)):byId.get(c.bone);
      if((target[m.to]??1)*m.output[0]<0)throw Error('映射不能翻转骨轴 '+c.id+' · '+m.to);
    }
  }
}

// Decomposing a world angle yields a principal value. Use its equivalent nearest
// the middle of the calibration interval, so ranges such as 160°–200° stay continuous.
export function mappingValue(input,m,space){
  const value=input[m.from];
  if(m.from!=='angle'||space!=='world')return value;
  const middle=(m.input[0]+m.input[1])/2;
  return middle+shortest(value-middle);
}

export function mapChannels(c,byId,local,world,signs){
  const sourceSpace=inputSpace(c),global=c.space==='world',dst=local.get(c.bone);
  const read=id=>worldChannels(world.get(id),signs.get(id));
  const input=sourceSpace==='world'?read(c.from):{...local.get(c.from)},out=global?read(c.bone):dst;
  const weights={};
  for(const m of c.mappings){
    const [a,b]=m.input,[lo,hi]=m.output,t=Math.max(0,Math.min(1,(mappingValue(input,m,sourceSpace)-a)/(b-a)));
    const v=lo+t*(hi-lo),key=m.to;
    if(key.startsWith('scale')&&v*out[key]<=0)throw Error('映射不能翻转骨轴 '+c.id);
    weights[key]=(c[mixChannel(key)]??m.mix??1)*(c.mix??1);
    out[key]+=(v-out[key])*weights[key];
  }
  if(global&&c.mix!==0){
    const b=byId.get(c.bone);
    setWorldPose(b,dst,world.get(b.parent)??unit,signs,boneWorld(unit,unit,out));
  }
  const report={inputSpace:sourceSpace,space:c.space??'local',from:c.from,bone:c.bone,input,output:{...out},weights};
  const p=byId.get(c.from).parent,parent=(world.get(p)??unit).slice();
  if(sourceSpace==='world'){
    report.source={local:{...local.get(c.from)},parent,sign:signs.get(c.from),parentSign:signs.get(p)??1};
  }else report.inputFrame=parent;
  return report;
}
