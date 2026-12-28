import {mapParameter} from './cubism-parameters.mjs';
import {validParamId} from './parameter-id.mjs';
import {visitParameterFields} from './parameter-rename.mjs';
import {checkPendulums} from './pendulums.mjs';
import {segmentOutputs} from './pendulum-planar.mjs';

export function packPendulums(model){
  checkPendulums(model);
  const rig={pendulums:structuredClone(model.rig.pendulums)};
  visitParameterFields({rig},(id,path)=>{
    const channel=model.rig.parameters[id].channel;
    if(channel)path.slice(1,-1).reduce((row,k)=>row[k],rig)[path.at(-1)]=channel;
  });
  return rig.pendulums;
}

function mapOutput(row,link,upstream=1){
  const target=link(row.output,'输出');
  row.output=target.name;
  if(target.gain!==upstream&&(row.gain===undefined||Number.isFinite(row.gain)))row.gain=(row.gain??1)*target.gain/upstream;
  return target.gain;
}

function planar(chain,link,losses){
  for(const input of chain.inputs){
    const {name,gain,origin}=link(input.parameter,'输入');
    input.parameter=name;
    if(Number.isFinite(input.gain))input.gain/=gain;
    if(Number.isFinite(input.center))input.center=input.center*gain+origin;
  }
  // Missing observations do not alter the motion of the remaining rods.
  for(const segment of chain.segments){
    const outputs=[];
    for(const row of segmentOutputs(segment)){
      try{mapOutput(row,link);outputs.push(row);}
      catch(error){losses.push(error.message);}
    }
    if(segment.outputs||!outputs.length){
      delete segment.output;
      segment.outputs=outputs;
    }
  }
}

function singleAxis(chain,link){
  const first=link(chain.input,'输入');
  chain.input=first.name;
  const bias=(chain.wind??0)+(chain.gravity??0);
  for(const field of ['wind','gravity'])if(Number.isFinite(chain[field]))chain[field]*=first.gain;
  // Each segment consumes the previous segment's displacement. All use the
  // same bias, so one non-zero force cannot span different input scales.
  let upstream=first.gain;
  for(const segment of chain.segments){
    if(bias&&upstream!==first.gain)throw Error('多段单轴摆链共用外力，请保持各段输入的量程和方向一致');
    upstream=mapOutput(segment,link,upstream);
  }
}

export function restorePendulum(source,id,parameters,options,losses){
  function link(key,role){
    try{
      if(!validParamId(key))throw Error('参数 ID 无效');
      const mapped=mapParameter(parameters,key,options);
      if(!mapped)throw Error('此参数已跳过');
      return mapped;
    }catch(error){throw Error(role+' '+key+' · '+error.message);}
  }
  const chain=structuredClone(source);
  chain.id=id;
  if(!Array.isArray(chain.segments)||chain.solver==='planar'&&!Array.isArray(chain.inputs))
    throw Error('原生摆链需要有效的分段和输入列表');
  if(chain.mixParameter!=null){
    const {name,gain,origin}=link(chain.mixParameter,'混合参数');
    if(gain!==1||origin!==0)throw Error('混合参数 '+chain.mixParameter+' 直接控制 0 至 1 权重，请保持单位和方向不变');
    chain.mixParameter=name;
  }
  if(chain.solver==='planar')planar(chain,link,losses);
  else singleAxis(chain,link);
  return chain;
}
