import {element} from './svg-dom.mjs';
import {weightMarkers,weightPreview} from './modeling-weight-preview.mjs';
import {brushCommands} from './weight-stroke.mjs';
import {brushSamples,captureEdit} from './modeling-edit-pointer.mjs';

export function mountWeightStroke(root,overlay,matrix,item,bone,{model,dispatch,notify,redraw,radius,review,active,preferences}){
  const markers=weightMarkers(root,overlay,item,bone);
  if(!active)return;
  const layer=element('g',{transform:'matrix('+matrix.join(' ')+')','pointer-events':'none'});
  const cursor=element('circle',{fill:'#ed960424',stroke:'#6c482b','vector-effect':'non-scaling-stroke',visibility:'hidden'});
  const trail=element('polyline',{fill:'none',stroke:'#ae6626','stroke-width':2,'vector-effect':'non-scaling-stroke'});
  layer.append(trail,cursor,markers.changed,markers.held);overlay.append(layer);
  let stroke,pending;
  root.style.cursor='crosshair';

  function clear(){
    if(pending)cancelAnimationFrame(pending);pending=null;
    stroke?.release();stroke=null;
    markers.reset();trail.removeAttribute('points');cursor.setAttribute('visibility','hidden');
  }
  function preview(){
    pending=null;
    if(!stroke)return;
    try{
      trail.setAttribute('points',stroke.cmd.path.map(p=>p.join(',')).join(' '));
      stroke.feedback.draw();
    }catch(e){clear();notify(e.message);}
  }
  function sample({point:p,pressure},released){
    const {cmd,feedback}=stroke,{path,pressures}=cmd;
    const prior=path.at(-1);
    // Zero during contact is a real taper. Only liftoff loses contact pressure.
    let force=pressures?pressure:1;
    if(released&&force===0)force=pressures.at(-1)??0;
    if(prior&&p[0]===prior[0]&&p[1]===prior[1]&&(!pressures||force===pressures.at(-1)))return;
    path.push(p);pressures?.push(force);feedback.sample(p,force);
  }
  function move(e){
    if(stroke&&stroke.pointer!==e.pointerId)return;
    const samples=brushSamples(layer,e),[x,y]=samples.at(-1).point;
    cursor.setAttribute('cx',x);cursor.setAttribute('cy',y);
    cursor.setAttribute('r',Math.max(0,stroke?.cmd.radius??radius.valueAsNumber)||0);
    cursor.setAttribute('visibility','visible');
    if(!stroke)return;
    for(const input of samples)sample(input,e.type==='pointerup');
    if(!pending)pending=requestAnimationFrame(preview);
  }
  root.addEventListener('pointermove',move);
  root.addEventListener('pointerleave',()=>{if(!stroke)cursor.setAttribute('visibility','hidden');});
  root.addEventListener('pointerdown',e=>{
    if(e.button||stroke)return;
    e.preventDefault();e.stopImmediatePropagation();
    try{
      const {cmd,ids,pen}=preferences();
      if(pen&&e.pointerType==='pen'&&cmd.op==='skin.brush')cmd.pressures=[];
      const feedback=weightPreview(model(),cmd,ids,markers);
      stroke={cmd,ids,feedback,pointer:e.pointerId,release:captureEdit(root,e,clear)};
      move(e);
    }catch(error){clear();notify(error.message);}
  },true);
  root.addEventListener('pointerup',async e=>{
    if(stroke?.pointer!==e.pointerId)return;
    const {cmd,ids}=stroke;
    try{
      move(e);clear();
      if(await review(cmd,ids,root))return;
      await dispatch(brushCommands(model(),cmd,ids));
      redraw();
    }catch(error){clear();notify(error.message);}
  });
}
