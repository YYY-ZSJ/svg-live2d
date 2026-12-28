import {frameRate} from './scene-model.mjs';
import {curveValid} from './value-curve.mjs';

export const rowPath=(path,i,indices)=>path+'['+(indices?.[i]??i)+']';

export function rowAt(row,source){
  if(!Array.isArray(row)||row.length<2||row.length>3||!Number.isFinite(row[0])||row.length===3&&row[2]==null)
    throw Object.assign(Error('需要 [时刻,值,可选曲线]'),{at:source});
  return row;
}

export function keyRounder(digits,path){
  if(digits===undefined)return v=>v;
  if(!Number.isInteger(digits)||digits<0||digits>12)throw Object.assign(Error(path+'.digits 需要 0 到 12 的整数'),{at:path+'.digits'});
  return v=>+v.toFixed(digits);
}

export function checkCurve(curve,path){
  if(curve!==undefined&&curve!=='pchip'&&!(typeof curve==='string'&&curveValid(curve)))
    throw Object.assign(Error('curve 可用 pchip、smooth、linear、step 或 inverseStep'),{at:path});
}

function inSeconds(rows,fps,path,indices){
  if(!Array.isArray(rows))throw Error(path+' 需要关键帧列表');
  return rows.map((row,i)=>{
    const at=rowPath(path,i,indices);
    const [frame,...rest]=rowAt(row,at);
    if(!Number.isSafeInteger(frame)||frame<0)throw Object.assign(Error('fps 下需要从 0 起的整数帧号'),{at});
    return [frame/fps,...rest];
  });
}

export function frameKeys(spec){
  if(spec.fps===undefined)return spec;
  if(!['string','number'].includes(typeof spec.fps))throw Error('keys.fps 需要帧率');
  const fps=frameRate(spec.fps);
  const seconds=(tracks,path)=>{
    if(!tracks||Array.isArray(tracks)||typeof tracks!=='object')throw Error(path+' 需要按通道 ID 分组');
    return Object.fromEntries(Object.entries(tracks).map(([id,rows])=>[id,inSeconds(rows,fps,path+'.'+id)]));
  };
  return {...spec,fps,params:seconds(spec.params,'keys.params'),
    ...spec.guard&&{guard:spec.guard.map(frame=>frame/fps)},
    ...spec.props!==undefined&&{props:seconds(spec.props,'keys.props')},
    ...spec.bones&&{bones:spec.bones.map(b=>({...b,rows:inSeconds(b.rows,fps,b.at,b.indices)}))}};
}

// Weighted harmonic interior slopes, with both ends at rest for a pose-to-pose move.
function slopes(rows,path,indices){
  const spans=[],rates=[],speed=new Array(rows.length).fill(0);
  for(const [i,row] of rows.entries()){
    const at=rowPath(path,i,indices);
    const [t,v]=rowAt(row,at);
    if(!Number.isFinite(v))throw Object.assign(Error('pchip 需要数值键'),{at});
    if(!i)continue;
    const dt=t-rows[i-1][0],rate=(v-rows[i-1][1])/dt;
    if(!(dt>0&&Number.isFinite(rate)))throw Object.assign(Error('pchip 需要严格递增的时刻和有限斜率'),{at});
    spans.push(dt);
    rates.push(rate);
    if(i===1)continue;
    const left=rates[i-2],right=rate;
    if(!left||!right||Math.sign(left)!==Math.sign(right))continue;
    const prev=spans[i-2],a=2*dt+prev,b=dt+2*prev;
    speed[i-1]=(a+b)/(a/left+b/right);
  }
  return {speed,rates};
}

export function shapeRows(rows,curve,path,indices){
  if(curve===undefined||rows.length<2)return rows;
  const spline=curve==='pchip'?slopes(rows,path,indices):null;
  return rows.map((row,i)=>{
    rowAt(row,rowPath(path,i,indices));
    if(i===rows.length-1||row.length===3)return row;
    if(!spline)return [...row,curve];
    const {speed,rates}=spline,rate=rates[i];
    // A later edit may move only the far endpoint of a hold. Do not turn a
    // native linear hold into a smooth departure on that future edit.
    if(!rate)return row;
    if(!speed[i]&&!speed[i+1])return [...row,'smooth'];
    return [...row,[1/3,speed[i]===0?0:speed[i]/rate/3,2/3,1-speed[i+1]/rate/3]];
  });
}
