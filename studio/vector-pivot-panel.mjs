import {element,importDrawing} from './svg-dom.mjs';
import {sourcePivot} from './vector-pivot.mjs';
import {layoutGeometry} from './vector-layout-geometry.mjs';

const inputs=[['x','枢轴 X'],['y','枢轴 Y'],['angle','旋转角度'],['scaleX','水平缩放'],['scaleY','垂直缩放'],['dx','平移 X'],['dy','平移 Y']];
export function mountPivotPanel({host,model,index,selected,dispatch,notify}){
  const panel=document.createElement('details');host.append(panel);
  panel.innerHTML='<summary>枢轴与对象变换</summary><output data-id></output><div data-stage></div><small>在静止原画上点击要作为枢轴的位置。</small><label>变换轴系<select aria-label="变换轴系" data-space><option value="local">对象局部</option><option value="root">画布</option></select></label>';
  const space=panel.querySelector('select'),stage=panel.querySelector('[data-stage]');
  stage.style.cssText='position:relative;height:185px;background:#f0f0ee';
  const art=document.createElement('div');art.style.cssText='position:absolute;inset:0';stage.append(art);
  const shadow=art.attachShadow({mode:'open'}),overlay=element('svg',{'aria-label':'源对象枢轴画布'});
  overlay.style.cssText='position:absolute;inset:0;width:100%;height:100%;cursor:crosshair;touch-action:none';stage.append(overlay);
  const marker=element('g',{'pointer-events':'none'});overlay.append(marker);
  const fields=new Map();
  for(const [key,title] of inputs){
    const label=document.createElement('label'),input=document.createElement('input');
    label.append(title,input);input.setAttribute('aria-label',title);input.type='number';input.step='any';input.value=key.startsWith('scale')?'1':'0';
    panel.append(label);fields.set(key,input);
  }
  const value=key=>fields.get(key).valueAsNumber,run=fn=>async e=>{try{await fn(e);}catch(err){notify(err.message);}};
  const anchor=(x,y,coordinates)=>dispatch({op:'transform.pivot',id:selected(),x,y,space:coordinates});
  function button(text,fn){const b=document.createElement('button');b.textContent=text;b.onclick=run(fn);panel.append(b);}
  button('设置枢轴坐标',()=>anchor(value('x'),value('y'),space.value));
  button('枢轴移到几何框中心',()=>{
    const id=selected(),box=layoutGeometry(model(),index(),{ids:[id]}).entries.get(id)?.bounds;
    if(!box)throw Error('所选对象缺少可测量的几何框，可直接点击原画');
    return anchor((box[0]+box[2])/2,(box[1]+box[3])/2,'root');
  });
  button('恢复源对象原点',()=>dispatch({op:'transform.pivot',id:selected(),clear:true}));
  button('围绕枢轴应用变换',()=>dispatch({op:'transform.around',id:selected(),space:space.value,...Object.fromEntries(inputs.slice(2).map(([key])=>[key,value(key)]))}));
  overlay.onclick=run(e=>{
    const point=new DOMPoint(e.clientX,e.clientY).matrixTransform(overlay.getScreenCTM().inverse());
    return anchor(point.x,point.y,'root');
  });
  let rev=-1,current=null,shownSpace='',documentModel;
  function refresh(){
    if(!panel.open)return;
    const m=model(),id=selected(),changed=m!==documentModel||rev!==m.revision;
    if(changed){
      const drawing=importDrawing(shadow,m.source.svg,m.view,m.resources);
      drawing.style.cssText='width:100%;height:100%;display:block';overlay.setAttribute('viewBox',m.view.join(' '));
      overlay.setAttribute('preserveAspectRatio',drawing.getAttribute('preserveAspectRatio')??'xMidYMid meet');
      documentModel=m;rev=m.revision;
    }
    if(!changed&&current===id&&space.value===shownSpace)return;
    current=id;shownSpace=space.value;const info=panel.querySelector('[data-id]');marker.replaceChildren();
    try{
      const location=sourcePivot(m,index(),id),p=location[shownSpace];info.textContent=id;
      fields.get('x').value=p[0];fields.get('y').value=p[1];
      const [x,y]=location.root,r=Math.max(...m.view.slice(2))*.018;
      marker.append(element('circle',{cx:x,cy:y,r,fill:'white',stroke:'#13445c','stroke-width':2,'vector-effect':'non-scaling-stroke'}),
        element('path',{d:'M'+(x-r)+' '+y+'h'+2*r+' M'+x+' '+(y-r)+'v'+2*r,stroke:'#13445c','stroke-width':1.5,'vector-effect':'non-scaling-stroke'}));
    }catch(e){info.textContent=id?e.message:'请先选择源对象';}
  }
  space.onchange=panel.ontoggle=refresh;return refresh;
}
