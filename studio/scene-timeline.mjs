import {captionSpans} from './scene-captions.mjs';
import {overlap} from './scene-sequence.mjs';
import {totalFrames} from './scene-model.mjs';
import {keyDrag} from './scene-key-drag.mjs';
import {sceneRuler} from './scene-ruler.mjs';
import {mixRate} from './export-wave.mjs';
import {peakColumns} from './audio-peaks.mjs';
import {sceneMix,sceneSample,waveformSeconds} from './scene-audio.mjs';

const captionTop=152;
export function sceneTimeline(host,{context,notify,run,redraw}){
  const canvas=host.querySelector('canvas'),cursor=host.querySelector('#cursor');
  const {view,mark:follow,position,update}=sceneRuler(host,redraw);
  const keysUI=keyDrag(host,view,context,notify),points=[];
  let loud=[],drag,bus,captions=[],from,to,fps;
  function frameAt(e){
    const u=position(e);
    let frame=view.at(u);
    if(e.shiftKey&&loud.length){
      const x=Math.round(u*loud.length);
      const peak=loud.slice(Math.max(0,x-7),x+8).reduce((a,b)=>a.value>=b.value?a:b);
      if(peak.value)frame=Math.max(view.start,Math.min(view.end-1,Math.round(peak.frame*fps/mixRate)));
    }
    return frame;
  }
  function scrub(e){
    const frame=frameAt(e),{seek,state}=context();
    if(e.clientY-host.getBoundingClientRect().top>=captionTop){
      const row=captions.find(c=>c.start<=frame&&frame<c.end);
      state.tab='captions';
      if(row)state.captionBus=row.shot===null?'film':'shot';
      seek(frame,row?.shot);return;
    }
    seek(frame);
  }
  host.onpointerdown=run(e=>{
    if(!e.isPrimary||e.button!==0||drag)return;
    host.setPointerCapture(e.pointerId);
    drag={id:e.pointerId,key:!e.shiftKey&&keysUI.begin(e,points)};
    if(!drag.key)scrub(e);
  });
  host.onpointermove=run(e=>{
    if(drag?.id!==e.pointerId)return;
    if(drag.key)keysUI.move(e,frameAt(e));else scrub(e);
  });
  host.onpointerup=run(e=>{
    if(drag?.id!==e.pointerId)return;
    const {key}=drag;drag=null;
    if(key)keysUI.end(e,frameAt(e));
  });
  function cancel(){
    drag=null;
    if(keysUI.cancel())notify('已取消拖键');
  }
  host.onpointercancel=host.onlostpointercapture=e=>{if(drag?.id===e.pointerId)cancel();};
  function draw(film,selected,actor,range,samples){
    update(totalFrames(film),range);
    if(!host.clientWidth)return;
    const w=canvas.width=host.clientWidth,h=canvas.height=host.clientHeight;
    fps=film.fps;
    const c=canvas.getContext('2d'),dx=w/view.span;
    const xAt=i=>(i-view.start)*dx;
    c.font='12px "Segoe UI", "Microsoft YaHei",sans-serif';
    const minStep=56/dx;
    const step=minStep<fps/2?Math.max(1,Math.ceil(minStep)):Math.ceil(minStep/fps)*fps;
    for(let n=Math.floor(view.start/step);n*step<view.end;n++){
      const i=Math.round(n*step);
      if(!view.contains(i))continue;
      c.fillStyle='#92a2b8';c.fillText(i,xAt(i)+4,16);
      c.fillStyle='#2e3541';c.fillRect(xAt(i),3,1,h-3);
    }
    let start=0;
    points.length=0;
    function keys(rows,y,start,index,actor){
      c.fillStyle='#ede8ff';
      for(const [time] of rows){
        if(!view.contains(start+time))continue;
        const x=xAt(start+time+.5);
        points.push({index,actor,time,frame:start+time,x,y});
        c.save();c.translate(x,y);c.rotate(Math.PI/4);c.fillRect(-3,-3,6,6);c.restore();
      }
    }
    function tracks(s,start,index){
      const active=index===selected;
      if(start+s.frames<=view.start||start>=view.end)return;
      const x=xAt(start);
      c.fillStyle=active?'#483e6b':'#342e4c';c.fillRect(x+1,58,s.frames*dx-2,22);keys(s.camera,69,start,index,null);
      const a=s.actors[active?actor:0];
      if(!a)return;
      c.fillStyle=active?'#3d5975':'#283d52';c.fillRect(xAt(start+a.start)+1,85,(a.end-a.start)*dx-2,22);
      keys(a.keys,96,start+a.start,index,active?actor:0);
    }
    let selectedStart;
    for(const [i,s] of film.shots.entries()){
      start-=overlap(s);
      const x=xAt(start),sw=s.frames*dx,active=i===selected,join=overlap(s)*dx;
      c.fillStyle=active?'#345c5b':'#273449';c.fillRect(x+1,25,sw-2,28);
      c.save();c.beginPath();c.rect(x+2,25,Math.max(0,sw-4),28);c.clip();
      if(join){
        c.fillStyle='#805b37';c.fillRect(x,25,join,28);
        c.strokeStyle='#f2bd7a';c.beginPath();c.moveTo(x,52);c.lineTo(x+join,26);
        if(s.transition.kind==='dissolve'){c.moveTo(x,26);c.lineTo(x+join,52);}
        c.stroke();
      }
      c.fillStyle=active?'#9be8d5':'#e0e7f1';c.fillText(String(i+1).padStart(2,'0')+'   '+s.name,Math.max(0,x+join)+10,44);c.restore();
      if(active)selectedStart=start;
      else tracks(s,start,i);
      start+=s.frames;
    }
    // The focused keys stay in front throughout the shared part of either shot.
    tracks(film.shots[selected],selectedStart,selected);
    const a=sceneSample(view.start,fps),b=sceneSample(view.end,fps);
    if(view.span>fps*waveformSeconds){
      loud=[];bus=null;
      c.fillStyle='#b2c3d4';c.fillText('放大至 '+waveformSeconds+' 秒内查看波形',8,135);
    }else if(film!==bus||loud.length!==w||a!==from||b!==to){
      if(samples)loud=peakColumns(samples,w,a,b);
      else{
        loud=peakColumns(sceneMix(film,view.start,view.end),w);
        for(const p of loud)p.frame+=a;
      }
      bus=film;from=a;to=b;
    }
    for(const [x,p] of loud.entries()){
      const size=38*Math.min(1,p.value);
      c.fillStyle=p.value>1?'#ff775d':'#6ebcad';c.fillRect(x,131-size/2,1,Math.max(1,size));
    }
    captions=captionSpans(film);
    for(const cue of captions){
      if(cue.end<=view.start||cue.start>=view.end)continue;
      const x=xAt(cue.start),width=Math.max(1,(cue.end-cue.start)*dx-2);
      c.fillStyle=cue.shot===null?'#585231':'#51405c';
      c.fillRect(x+1,captionTop+2,width,22);
      c.save();c.beginPath();c.rect(x+1,captionTop+2,width,22);c.clip();
      c.fillStyle='#faf0d7';c.fillText(cue.text.replaceAll('\n',' · '),Math.max(0,x)+6,captionTop+17);c.restore();
    }
    const left=Math.max(0,xAt(range[0])),right=Math.min(w,xAt(range[1]));
    c.fillStyle='#070b128a';c.fillRect(0,23,left,h);c.fillRect(right,23,w,h);
    if(left<right){c.fillStyle='#80d7c6';c.fillRect(left,21,right-left,2);}
  }
  function mark(frame){
    const moved=follow(frame);
    cursor.hidden=!view.contains(frame);
    cursor.style.left=view.fraction(frame)*100+'%';
    return moved;
  }
  return {draw,mark,cancel,reset(){cancel();view.reset(view.count);redraw();}};
}
