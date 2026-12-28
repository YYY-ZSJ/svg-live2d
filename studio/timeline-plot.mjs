import {drawDots} from './timeline-density.mjs';
import {element} from './svg-dom.mjs';
import {handles} from './motion-graph.mjs';
import {defaultEase,keyTime,canEase} from './timeline-rows.mjs';
import {keyRef,refId} from './timeline-timing.mjs';

const ink={param:'#087d76',bone:'#355eb1',constraint:'#9b5028',material:'#923976',tint:'#923976',
  deform:'#7354b6',path:'#7354b6',bounds:'#7354b6',events:'#b64a10'};
const margin=10,rowHeight=36;
const number=n=>Number(n.toFixed(4));
function label(x,y,text,anchor='middle'){
  const t=element('text',{x,y,'font-size':10,fill:'#536c80','text-anchor':anchor});
  t.textContent=text;return t;
}
export function timeAxis(duration,width,fps){
  const span=width-2*margin,frames=duration*fps;
  const x=t=>margin+span*t/duration;
  const time=x=>Math.max(0,Math.min(duration,(x-margin)*duration/span));
  const step=[1,2,3,4,6,8,12,16,24,30,48,60,120,240,480,960].find(n=>n*span/frames>=34)??Math.ceil(40*frames/span);
  return {x,time,width,span,duration,fps,step,frames};
}

function ruler(clock,header,grid,height,left,right){
  const {step,frames,width,x,time,fps}=clock;
  header.replaceChildren();
  const start=Math.floor(time(left)*fps/step)*step,stop=Math.min(frames,time(right)*fps);
  const lines=[];
  function tick(n){
    const u=x(n/fps),end=n===frames;
    lines.push('M'+u+' 0V'+height);
    if(end||!n||width-u>88)header.append(label(u,15,number(n),end?'end':n?'middle':'start'));
  }
  for(let n=start;n<stop;n+=step)tick(n);
  if(right>=width-margin)tick(frames);
  grid.setAttribute('d',lines.join(''));
}

function chart(channel,clock,top,height,active,left,right){
  const {row,keys,sample}=channel,t=keyTime;
  const start=clock.time(left),end=clock.time(right);
  const numeric=canEase(row),count=Math.max(1,Math.min(512,Math.ceil((clock.x(end)-clock.x(start))/2)));
  const at=i=>start+(end-start)*i/count;
  const values=numeric?Array.from({length:count+1},(_,i)=>sample(at(i))):[];
  const knots=keys?.map(k=>k[1])??[];
  const tangents=[];
  if(numeric&&active>=0&&keys[active+1]){
    const [a,u,c]=keys[active],[b,v]=keys[active+1],h=handles(c??defaultEase(row));
    if(h&&u!==v)for(const k of [0,2])tangents.push([a+(b-a)*h[k],u+(v-u)*h[k+1]]);
  }
  let lo=Infinity,hi=-Infinity;
  if(numeric)for(const v of [...values,...knots,...tangents.map(p=>p[1])]){
    lo=Math.min(lo,v);hi=Math.max(hi,v);
  }
  const y=v=>top+(hi>lo?height-8-(height-16)*(v-lo)/(hi-lo):height/2);
  const grouped=new Map();
  if(row.type==='events')for(const k of row.keys){
    if(!grouped.has(t(k)))grouped.set(t(k),[]);
    grouped.get(t(k)).push(k);
  }
  const points=[];
  let focus;
  for(const [index,k] of row.keys.entries()){
    const x=clock.x(t(k));
    if(x<left||x>right)continue;
    const events=grouped.get(t(k)),ref=keyRef(row,k);
    const cy=events?top+height*(events.indexOf(k)+1)/(events.length+1):y(knots[index]);
    const p={x,y:cy,ref,id:refId(ref),channel,index,k};
    if(index===active)focus=p;
    points.push(p);
  }
  const path=values.length?values.map((v,i)=>number(clock.x(at(i)))+','+number(y(v))).join(' '):null;
  const controls=[];
  if(focus&&tangents.length){
    focus.end={x:clock.x(t(row.keys[active+1])),y:y(knots[active+1])};
    tangents.forEach(([t,v],side)=>controls.push({x:clock.x(t),y:y(v),anchor:side?focus.end:focus,side}));
  }
  return {points,path,lo,hi,tangents:controls};
}

function drawChart(body,band,selected,clock,active,left,right){
  const {channel,top,height}=band,{row}=channel,color=ink[row.type]??'#487487';
  const index=active?.row===row.id?row.keys.findIndex(k=>refId(keyRef(row,k))===refId(active)):-1;
  const {points,path,tangents,lo,hi}=chart(channel,clock,top,height,index,left,right);
  band.points=points;
  if(index>=0)body.append(element('rect',{x:0,y:top,width:clock.width,height,fill:'#e1f4f2','fill-opacity':.62}));
  body.append(element('path',{d:'M0 '+(top+height)+'h'+clock.width,stroke:'#dce6eb'}));
  const event=row.type==='events';
  const markers=event?points:drawDots(body,points,selected,index,color);
  if(path&&markers===points)body.append(element('polyline',{points:path,fill:'none',stroke:color,'stroke-width':1.6}));
  if(index>=0&&hi>lo&&height>60){
    body.append(label(4,top+11,number(hi),'start'),label(4,top+height-3,number(lo),'start'));
  }
  for(const {x,y,side,anchor} of tangents){
    body.append(element('line',{x1:anchor.x,y1:anchor.y,x2:x,y2:y,stroke:'#a76721','stroke-dasharray':'3 2'}),
      element('rect',{x:x-5,y:y-5,width:10,height:10,rx:2,fill:'#f6bf50',stroke:'#7b4c19',
        'data-handle':side,'aria-label':side?'终点切线':'起点切线',role:'button'}));
  }
  const marker=element(event?'rect':'circle',{...(event?{width:8,height:8}:{r:4}),
    stroke:color,fill:'white','stroke-width':1.65,'data-track':row.id,role:'button',tabindex:0});
  for(const p of markers){
    const {x,y,k,ref,id,index:i}=p,hit=selected.has(id);
    const text=number(ref.time*clock.fps)+' 帧 · '+(event?k.name:channel.keys[i][1]??'恢复');
    const node=marker.cloneNode();
    node.setAttribute(event?'x':'cx',event?x-4:x);
    node.setAttribute(event?'y':'cy',event?y-4:y);
    if(event)node.setAttribute('transform','rotate(45 '+x+' '+y+')');
    if(hit){node.setAttribute('stroke','#793912');node.setAttribute('fill','#ffbf54');}
    node.setAttribute('data-key',i);
    node.setAttribute('aria-label',row.label+' '+text);
    node.setAttribute('aria-pressed',hit);
    body.append(node);p.node=node;
    if(event&&(!row.keys[i+1]||clock.x(keyTime(row.keys[i+1]))>x+80)&&clock.width>x+72)body.append(label(x+9,y+4,k.name.slice(0,6),'start'));
  }
}

export function drawPlot(plot,header,channels,clock,selected,active,expanded){
  let top=0;
  const bands=channels.map(channel=>{
    const {row}=channel,focus=active?.row===row.id&&canEase(row);
    let height=focus?(expanded?104:76):rowHeight;
    if(row.type==='events'){
      const counts=new Map();
      for(const k of row.keys){
        const n=(counts.get(k.time)??0)+1;
        counts.set(k.time,n);height=Math.max(height,16*(n+1));
      }
    }
    const band={channel,top,height};top+=height;return band;
  });
  const grid=element('path',{stroke:'#e6edf2'});
  header.setAttribute('width',clock.width);plot.setAttribute('width',clock.width);
  plot.setAttribute('height',top||rowHeight);plot.replaceChildren(grid);
  let rulerPage;
  const group=element('g');plot.append(group);
  const slots=bands.reduce((n,b)=>n+b.channel.row.keys.length,0);
  // Keep short sheets intact for keyboard traversal. Large sheets only need
  // interactive SVG nodes for the visible rows and the next few to scroll in.
  const windowed=slots>1600||bands.length>80||clock.width>8192;
  const overscan=rowHeight;
  function update(scrollTop,scrollLeft,width,height){
    const stride=width/4;
    const page=windowed?Math.floor(scrollLeft/stride):0;
    const left=windowed?(page-.5)*stride:0;
    const right=windowed?(page+1.5)*stride+width:clock.width;
    if(rulerPage!==page){
      ruler(clock,header,grid,top||rowHeight,left,right);
      rulerPage=page;
    }
    const first=scrollTop-overscan,last=scrollTop+height+overscan;
    const mounted=[];
    for(const b of bands){
      const visible=!windowed||b.top+b.height>=first&&b.top<=last;
      if(b.node&&(!visible||b.page!==page)){
        b.node.remove();b.node=null;b.points=null;
      }
      if(!visible)continue;
      if(!b.node){
        b.page=page;b.node=element('g');
        drawChart(b.node,b,selected,clock,active,left,right);
        group.append(b.node);
      }
      mounted.push(b);
    }
    return mounted;
  }
  return {bands,update};
}
