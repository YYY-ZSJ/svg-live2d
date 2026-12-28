import {element} from './svg-dom.mjs';
import {at,invert} from './geometry.mjs';
import {alignBoneOverlay,scenePoint,sceneScale} from './modeling-chain-view.mjs';

export function pointPicker(art,matrix,pick){
  const layer=document.createElement('div');
  layer.setAttribute('data-contact-picker','');
  layer.style.cssText='position:absolute;inset:0;cursor:crosshair;touch-action:none;z-index:6';
  const inverse=invert(matrix);
  layer.onpointerdown=e=>{
    e.stopPropagation();e.preventDefault();
    if(e.button===0)pick(at(inverse,scenePoint(art,e)));
  };
  art.closest('#board').append(layer);
  return layer;
}

const dot=([cx,cy],r,fill)=>element('circle',{cx,cy,r,fill,stroke:'#fff','stroke-width':r/3});
function trail(group,frames,key,color,scale){
  group.append(element('polyline',{points:frames.map(f=>f[key]).join(' '),fill:'none',
    stroke:color,'stroke-width':2*scale,'stroke-linejoin':'round'}));
  const every=Math.ceil(frames.length/60);
  for(let i=0;i<frames.length;i+=every)group.append(dot(frames[i][key],2.5*scale,color));
}

export function drawContact(art,trace,after){
  const overlay=element('svg',{'data-contact-trace':'',width:'100%',height:'100%',viewBox:art.getAttribute('viewBox')});
  overlay.style.cssText='position:absolute;inset:0;pointer-events:none;overflow:hidden';
  const group=element('g');
  overlay.append(group);art.closest('#board').append(overlay);
  alignBoneOverlay(overlay,group,art);
  const s=sceneScale(art),{frames,peak}=trace;
  trail(group,frames,'anchor','#217bc1',s);
  trail(group,frames,'point','#b32851',s);
  const [x1,y1]=peak.anchor,[x2,y2]=peak.point;
  group.append(element('line',{x1,y1,x2,y2,stroke:'#453543','stroke-width':s,'stroke-dasharray':[3*s,2*s].join(' ')}));
  group.append(dot(peak.point,4*s,'#b32851'),dot(peak.anchor,5*s,'#217bc1'));
  if(after)trail(group,after.frames,'point','#008766',s);
  const cursor=element('circle',{r:s*7,stroke:'#141e2f',fill:'none','stroke-width':1.6*s});
  group.append(cursor);
  return {
    remove:()=>overlay.remove(),
    update(time,matrix,point){
      const visible=matrix&&time>=frames[0].time&&time<=frames.at(-1).time;
      cursor.setAttribute('visibility',visible?'visible':'hidden');
      if(!visible)return;
      const [cx,cy]=at(matrix,point);
      cursor.setAttribute('cx',cx);cursor.setAttribute('cy',cy);
    }
  };
}
