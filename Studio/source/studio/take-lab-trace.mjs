import {faceMapping} from './face-response.mjs';
import {parameterTrack} from './parameter-cycle.mjs';
import {labels} from './stream-view.mjs';
import {reading} from './stream-response.mjs';

const el=id=>document.getElementById(id);
function trace(canvas,take,patch,id){
  const dpr=window.devicePixelRatio||1;
  const width=canvas.width=Math.round(canvas.clientWidth*dpr);
  const height=canvas.height=Math.round(canvas.clientHeight*dpr);
  if(!id||!width||!height)return;
  const {frames,duration,report,model}=take,param=model.rig.parameters[id];
  const g=canvas.getContext('2d'),style=getComputedStyle(canvas);
  const x=t=>width*t/duration;
  const y=v=>height*.92-(v-param.min)/(param.max-param.min)*height*.84;
  g.lineWidth=1.75*dpr;
  g.lineJoin='round';
  if(patch){
    const {from,to}=patch.summary;
    g.fillStyle='#94ebca1c';g.fillRect(x(from),0,x(to-from),height);
  }
  g.beginPath();g.strokeStyle=style.getPropertyValue('--accent');
  for(const [i,f] of frames.entries()){
    const px=x(f.time-frames[0].time),py=y(f.pose[id]);
    if(!i||f.time-frames[i-1].time>report.gaps.above+1e-9)g.moveTo(px,py);
    else g.lineTo(px,py);
  }
  g.stroke();
  if(!patch?.summary.channels.includes(id))return;
  const {from,to}=patch.summary,keys=patch.model.animation.clips.find(c=>c.id===patch.summary.id).tracks[id];
  const steps=Math.max(1,Math.ceil(x(to-from)));
  g.beginPath();g.strokeStyle=style.getPropertyValue('--mint');
  for(let i=0;i<=steps;i++){
    const t=(to-from)*i/steps,v=parameterTrack(param,keys,t,'smooth',param.timePrecision);
    g.lineTo(x(t+from),y(v));
  }
  g.stroke();
}

export function takeTrace(){
  let segment,patch,id,rows=[],left,right;
  const canvas=el('chart'),panel=el('tracks');
  const selected=()=>rows.filter(r=>r.box.checked).map(r=>r.name);
  const paint=()=>trace(canvas,segment,patch,id);
  new ResizeObserver(paint).observe(canvas);
  function observe(a,b){
    left=a;right=b;
    for(const row of rows){
      reading(row.original,a[row.name]);reading(row.edited,b[row.name]);
    }
    reading(el('leftValue'),a[id]);reading(el('rightValue'),b[id]);
  }
  function focus(name){
    id=name;
    el('traceLabel').textContent=id?id+(patch?.summary.channels.includes(id)?' · 原采样与修补':' · 原采样'):'工程主轴';
    if(left)observe(left,right);
    paint();
  }
  function open(take,result,seek){
    segment=take;patch=result;
    panel.replaceChildren();rows=[];
    const checked=result?.summary.channels??[];
    const mapped=take?faceMapping(take.model.rig.parameters):{};
    for(const name of take?.report.channels??[]){
      const row=document.createElement('label'),box=document.createElement('input');
      box.type='checkbox';box.value=name;box.checked=checked.includes(name);
      box.onfocus=()=>focus(name);box.onchange=()=>{el('bridge').disabled=!selected().length;focus(name);};
      const title=document.createElement('span');
      title.textContent=labels[Object.keys(mapped).find(key=>mapped[key]===name)]??name;title.title=name;
      const original=document.createElement('output'),edited=document.createElement('output');
      original.className='original';original.setAttribute('aria-live','off');edited.setAttribute('aria-live','off');
      const peak=take.report.peaks[name]?.[0],jump=document.createElement('button');
      jump.disabled=peak===undefined;
      jump.textContent=jump.disabled?'—':peak.toFixed(2)+' s';
      jump.title=jump.disabled?'未偏离默认值':'跳到'+title.textContent+'峰值';
      jump.setAttribute('aria-label',jump.title);
      jump.onclick=()=>{focus(name);seek(peak);};
      const line=document.createElement('div');line.className='track';
      row.append(box,title);line.append(row,jump,original,edited);panel.append(line);
      rows.push({name,box,original,edited});
    }
    el('bridge').disabled=!selected().length;
    focus(checked[0]??rows[0]?.name);
  }
  return {open,observe,selected};
}
