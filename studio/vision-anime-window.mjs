import {element} from './svg-dom.mjs';
import {restImage} from './structure-rest-image.mjs';

const numbers=input=>input.value.trim().split(/[\s,，]+/).map(Number);
const show=values=>values.map(n=>+n.toFixed(4)).join(' ');

export function mountMotionWindow(host,{model,part,region,direction}){
  const panel=document.createElement('details');
  panel.innerHTML='<summary>在原画上拖选动作范围</summary><label>拖选方式<select data-drag-mode><option value="region">矩形范围</option><option value="direction">从根向梢</option></select></label><label><input type="checkbox" data-focus checked>放大选中部件</label>';
  host.append(panel);
  const stage=element('svg',{width:'100%',height:250,tabindex:0,'aria-label':'原画上的动作范围'});
  stage.style.touchAction='none';stage.style.cursor='crosshair';panel.append(stage);
  const art=element('image',{preserveAspectRatio:'none'}),box=element('rect',{fill:'#7ab8df','fill-opacity':.18,stroke:'#146091','vector-effect':'non-scaling-stroke'}),
        line=element('line',{stroke:'#a63523','stroke-width':2,'vector-effect':'non-scaling-stroke'});
  stage.append(art,box,line);
  const mode=panel.querySelector('select'),focus=panel.querySelector('[data-focus]');
  if(!direction)mode.closest('label').remove();
  if(!part)focus.closest('label').remove();
  let current,lastRevision=-1,drag=null;
  function screenPoint(e){
    const point=new DOMPoint(e.clientX,e.clientY).matrixTransform(stage.getScreenCTM().inverse());
    const [x,y,w,h]=model().view;
    return [Math.min(x+w,Math.max(x,point.x)),Math.min(y+h,Math.max(y,point.y))];
  }
  function paint(bounds=numbers(region),arrow=null){
    const valid=bounds.length===4&&bounds.every(Number.isFinite)&&bounds[0]<bounds[2]&&bounds[1]<bounds[3];
    box.style.display=valid?'':'none';line.style.display=arrow?'':'none';
    if(valid){const [x,y,r,b]=bounds;for(const [k,v] of Object.entries({x,y,width:r-x,height:b-y}))box.setAttribute(k,v);}
    if(arrow){const [[x1,y1],[x2,y2]]=arrow;for(const [k,v] of Object.entries({x1,y1,x2,y2}))line.setAttribute(k,v);}
  }
  function refresh(){
    if(!panel.open)return;
    const m=model(),[x,y,w,h]=m.view,bounds=part?.()?.bounds;
    if(m!==current||m.revision!==lastRevision){
      art.setAttribute('href',restImage(m));for(const [k,v] of Object.entries({x,y,width:w,height:h}))art.setAttribute(k,v);
      current=m;lastRevision=m.revision;drag=null;
    }
    let view=m.view;
    if(focus.checked&&bounds){
      const [l,t,r,b]=bounds,pad=Math.max(r-l,b-t)*.14;
      if(r>l&&b>t)view=[l-pad,t-pad,r-l+2*pad,b-t+2*pad];
    }
    stage.setAttribute('viewBox',view.join(' '));paint();
  }
  const ordered=(a,b)=>[Math.min(a[0],b[0]),Math.min(a[1],b[1]),Math.max(a[0],b[0]),Math.max(a[1],b[1])];
  stage.onpointerdown=e=>{
    if(e.button!==0||!e.isPrimary||(part&&!part()))return;
    drag={start:screenPoint(e),id:e.pointerId,source:part?.()?.id,mode:mode.value};
    stage.setPointerCapture(e.pointerId);e.preventDefault();
  };
  stage.onpointermove=e=>{
    if(drag?.id!==e.pointerId)return;
    const p=screenPoint(e);drag.mode==='region'?paint(ordered(drag.start,p)):paint(undefined,[drag.start,p]);
  };
  stage.onpointerup=e=>{
    if(drag?.id!==e.pointerId)return;
    const {start,source,mode:which}=drag,end=screenPoint(e);drag=null;stage.releasePointerCapture(e.pointerId);
    if(source!==part?.()?.id){paint();return;}
    if(which==='region'){
      const v=ordered(start,end);if(v[2]>v[0]&&v[3]>v[1]){region.value=show(v);region.dispatchEvent(new Event('input'));}paint();
    }else{
      const dx=end[0]-start[0],dy=end[1]-start[1],size=Math.hypot(dx,dy);
      if(size){direction.value=show([dx/size,dy/size]);paint(undefined,[start,end]);}
    }
  };
  stage.onpointercancel=()=>{drag=null;paint();};
  panel.ontoggle=focus.onchange=refresh;region.addEventListener('input',()=>paint());
  return refresh;
}
