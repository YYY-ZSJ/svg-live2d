import {element} from './svg-dom.mjs';

export const gradientControls={linearGradient:[['start','起点'],['end','终点']],radialGradient:[['center','中心'],['radius','半径'],['focus','焦点']]};
function value(v,range,origin=0){
  if(typeof v==='string'&&v.endsWith('%'))return origin+parseFloat(v)*range/100;
  return Number(v);
}
function positions(type,a,box){
  const [x,y,w,h]=box;
  if(type==='linearGradient')return {start:[value(a.x1??'0%',w,x),value(a.y1??'0%',h,y)],end:[value(a.x2??'100%',w,x),value(a.y2??'0%',h,y)]};
  const center=[value(a.cx??'50%',w,x),value(a.cy??'50%',h,y)];
  return {center,focus:[a.fx===undefined?center[0]:value(a.fx,w,x),a.fy===undefined?center[1]:value(a.fy,h,y)],
    radius:[center[0]+value(a.r??'50%',Math.hypot(w,h)/Math.SQRT2),center[1]]};
}
export function mountGradientCanvas({host,read,write,control,notify}){
  const shadow=host.attachShadow({mode:'open'}),svg=element('svg',{'aria-label':'渐变坐标画布'});
  svg.style.cssText='width:100%;height:185px;display:block;background:#e7ecee;touch-action:none;cursor:crosshair';shadow.append(svg);
  const defs=element('defs'),field=element('rect',{fill:'url(#gradient-paint)'}),marks=element('g');svg.append(defs,field,marks);
  let active=null;
  function draw(){
    let s;try{s=read();}catch{return;}
    const {type,coords,box,transform,spread,stops}=s,p=positions(type,coords,box),[x,y,width,height]=box;
    const attrs=type==='linearGradient'?{x1:p.start[0],y1:p.start[1],x2:p.end[0],y2:p.end[1]}:
      {cx:p.center[0],cy:p.center[1],fx:p.focus[0],fy:p.focus[1],r:p.radius[0]-p.center[0],fr:value(coords.fr??0,Math.hypot(width,height)/Math.SQRT2)};
    const grad=element(type,{id:'gradient-paint',gradientUnits:'userSpaceOnUse',...attrs,spreadMethod:spread||'pad',gradientTransform:transform||''});
    for(const stop of stops)grad.append(element('stop',{offset:stop.offset,'stop-color':stop.color,'stop-opacity':stop.opacity??1}));
    defs.replaceChildren(grad);
    for(const [k,v] of Object.entries({x,y,width,height}))field.setAttribute(k,v);
    const pad=.09*Math.max(width,height),r=.027*Math.max(width,height);
    svg.setAttribute('viewBox',[x-pad,y-pad,width+2*pad,height+2*pad].join(' '));marks.replaceChildren();marks.setAttribute('transform',transform||'');
    const names=gradientControls[type].map(v=>v[0]);
    marks.append(element('polyline',{points:names.map(k=>p[k].join(',')).join(' '),fill:'none',stroke:'#fff','stroke-width':1.2,'stroke-dasharray':'4 3','vector-effect':'non-scaling-stroke','pointer-events':'none'}));
    for(const [key,title] of gradientControls[type]){
      const [cx,cy]=p[key],node=element('circle',{cx,cy,r,'data-control':key,'aria-label':title,fill:key===control.value?'#166c82':'white',stroke:'#24373f','stroke-width':1.5,'vector-effect':'non-scaling-stroke'});
      marks.append(node);
    }
  }
  function place(e){
    const state=read(),inverse=marks.getScreenCTM().inverse(),p=new DOMPoint(e.clientX,e.clientY).matrixTransform(inverse);
    if(![p.x,p.y].every(Number.isFinite))throw Error('渐变变换不可逆，请先修正 gradientTransform');
    const c={...state.local},xy={start:['x1','y1'],end:['x2','y2'],center:['cx','cy'],focus:['fx','fy']}[active];
    if(xy){c[xy[0]]=p.x;c[xy[1]]=p.y;}
    else{const o=positions(state.type,state.coords,state.box).center;c.r=Math.hypot(p.x-o[0],p.y-o[1]);}
    write(c);draw();
  }
  function motion(e){try{place(e);}catch(err){active=null;notify(err.message);}}
  svg.onpointerdown=e=>{if(e.button!==0)return;
    const current=marks.querySelector('[data-control="'+control.value+'"]'),p=new DOMPoint(e.clientX,e.clientY);
    const overCurrent=current?.isPointInFill(p.matrixTransform(current.getScreenCTM().inverse()));
    active=overCurrent?control.value:e.target.closest('[data-control]')?.dataset.control??control.value;
    control.value=active;svg.setPointerCapture(e.pointerId);motion(e);};
  svg.onpointermove=e=>{if(active)motion(e);};svg.onpointerup=e=>{if(active)motion(e);active=null;};svg.onpointercancel=()=>{active=null;};
  return draw;
}
