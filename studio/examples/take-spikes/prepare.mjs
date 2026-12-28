import {mkdirSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';

const [folder,...extra]=process.argv.slice(2);
if(!folder||extra.length)throw Error('请给一个新目录，例如 node studio/examples/take-spikes/prepare.mjs demo-take');
mkdirSync(folder);
const save=(name,value)=>writeFileSync(join(folder,name),JSON.stringify(value),{flag:'wx'});

function eye(side){
  return {blink:'blink'+side,white:'white'+side,iris:['iris'+side,'pupil'+side],light:'light'+side,
    upper:'upper'+side,lower:'lower'+side,brow:'brow'+side};
}
save('eyes.json',{turn:true,roll:'portrait',eyes:{L:eye('L'),R:eye('R')},gaze:true,mouth:'mouth'});

// 合成试件。非零录制起点，按毫秒时钟采样，相邻帧距交替为 33 或 34 毫秒。
const frames=[],fps=30,duration=600;
for(let i=0;i<=duration*fps;i++){
  const t=Math.round(1000*i/fps)/1000;
  const distance=Math.abs(i%(2*fps)-fps);
  const blink=Math.max(0,Math.min(1,(5-distance)/3));
  const pose={
    yaw:.8*Math.sin((t-374.5)*2),pitch:.3*Math.cos(t),roll:-8*Math.sin(t*.6),
    open:t===378.4 ? .02 : .65+.21*Math.cos((t-378.4)*9),
    blinkL:t===375?0:blink,blinkR:t===367.533 ? .94 : blink,
    gazeX:.4*Math.sin(t*.95),gazeY:.22*Math.cos(t*.72)
  };
  frames.push({time:100+t,pose});
}
frames[0].tracking='tracked';
save('capture.json',frames);
