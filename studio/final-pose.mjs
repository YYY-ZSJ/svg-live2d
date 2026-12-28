import {unit} from './geometry.mjs';
import {trackSegment} from './value-curve.mjs';
import {affineDefaults,boneChannels,boneWorld,inheritedAxes,relativeBone,shortest} from './skeleton-transform.mjs';

export const localValues=p=>boneChannels.map(k=>p[k]??affineDefaults[k]);
export const localPose=values=>Object.fromEntries(boneChannels.map((k,i)=>[k,values[i]]));
const det=m=>m[0]*m[3]-m[1]*m[2];
const decompose=m=>localValues(relativeBone({angle:0},null,unit,m,1,1));
const compose=v=>boneWorld(unit,unit,localPose(v));

export function validateFinal(value,channel,first,bone){
  if(!Array.isArray(value)||value.length!==6||!value.every(Number.isFinite))throw Error('最终骨姿态需要六个有限数值');
  if(channel==='world'){
    if(Math.abs(det(value))<1e-9||Math.sign(det(value))!==Math.sign(det(first)))throw Error('世界矩阵不可奇异或在两键间翻面');
    decompose(value);
  }else if(Math.abs(value[5])>=90||value[3]*(bone.scaleX??1)<=0||value[4]*(bone.scaleY??1)<=0)
    throw Error('局部最终姿态的缩放符号或剪切角度无效');
}

// Keep rotations and signed scale separate. Direct coefficient interpolation
// would collapse the bone halfway through a half turn.
function interpolate(a,b,t,rest=a){
  const out=[];
  for(let i=0;i<6;i++){
    if(i===3||i===4)out[i]=a[i]*Math.pow(b[i]/rest[i],t);
    else if(i===5){
      const slope=x=>Math.tan(x*Math.PI/180);
      out[i]=Math.atan(slope(a[i])+t*(slope(b[i])-slope(rest[i])))*180/Math.PI;
    }else out[i]=a[i]+t*(i===2?shortest(b[i]-rest[i]):b[i]-rest[i]);
  }
  return out;
}

export function sampleFinal(keys,channel,t){
  const [i,j,u]=trackSegment(keys,t,'linear'),a=keys[i][1],b=keys[j][1];
  if(u===0)return a;
  if(u===1)return b;
  return channel==='world'?compose(interpolate(decompose(a),decompose(b),u)):interpolate(a,b,u);
}

function blend(a,row,rest){
  if(row.mode!=='add'&&row.weight===1)return [...row.value];
  const ref=row.mode==='add'?rest:a;
  if(row.channel==='local')return interpolate(a,row.value,row.weight,ref);
  return compose(interpolate(decompose(a),decompose(row.value),row.weight,decompose(ref)));
}

export function finalMatrices(bones,local,tracks,bind,signs,active){
  const result=new Map();
  for(const b of bones){
    const parent=result.get(b.parent)??unit,sign=signs.get(b.parent)??1;
    const axes=inheritedAxes(parent,b.inherit,sign);
    let p=local.get(b.id),m=boneWorld(parent,axes,p,b);
    if(active.has(b.id))for(const row of tracks[b.id]??[]){
      if(row.channel==='world'){
        m=blend(m,row,bind.get(b.id));
        p=relativeBone(b,b.parent,parent,m,signs.get(b.id),sign);
      }else{
        p=localPose(blend(localValues(p),row,localValues(b)));
        m=boneWorld(parent,axes,p,b);
      }
      local.set(b.id,p);
    }
    result.set(b.id,m);
  }
  return result;
}

export const overridesBone=rows=>rows?.some(r=>r.mode==='override'&&r.weight===1);
