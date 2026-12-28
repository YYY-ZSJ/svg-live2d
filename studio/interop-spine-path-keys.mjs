import {externalId,readScalars,spineKeys} from './interop-spine-tracks.mjs';
import {mixFrames} from './interop-spine-components.mjs';
import {pathMix,pathUnit} from './interop-spine-path.mjs';

const fields={rotateMix:'mixRotate',translateMix:'mixX',translateMixY:'mixY'};
const distance=k=>k==='position'||k==='spacing';
export function readPathKeys(timelines,c,losses){
  const out=[];
  function add(channel,keys){
    out.push({id:externalId('SpineKey',c.id,channel),kind:'constraint',target:c.id,channel,timePrecision:'float32',keys});
  }
  for(const [key,frames] of Object.entries(timelines)){
    if(distance(key)){
      add(key,readScalars(frames,'value',0,pathUnit(c,key)));continue;
    }
    if(key!=='mix'){losses.push(c.id+' 不支持的路径动画 '+key);continue;}
    const values=frames.map(f=>({...f,mixY:f.mixY??f.mixX??1}));
    for(const [i,[channel,field]] of Object.entries(fields).entries()){
      const keys=readScalars(values,field,i*4,1,1);
      if(keys.some(([,v])=>v<0||v>1))throw Error('路径动画权重超出范围');
      add(channel,keys);
    }
  }
  return out;
}
export function writePathKeys(rows,c,losses){
  const data={},mix=[];
  for(const row of rows){
    const k=row.channel;
    if(distance(k))data[k]=spineKeys(row.keys,1/pathUnit(c,k),0,'linear');
    else if(k==='mix'||Object.hasOwn(fields,k))mix.push(row);
    else losses.push(c.id+' 的路径角度偏移动画应先烘焙');
  }
  if(mix.length)data.mix=mixFrames(mix,c,pathMix,losses);
  return Object.keys(data).length?data:undefined;
}
