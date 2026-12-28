import {captureEdit} from './modeling-edit-pointer.mjs';
import {keepMarkerSize} from './stage-detail.mjs';
import {at,invert,unit} from './geometry.mjs';
import {restBoneFrames} from './skeleton.mjs';
import {normalizedWeights,vertexWeights} from './skin-weights.mjs';
import {localDirection,bearing,inheritedAxes,shortest} from './skeleton-transform.mjs';
import {element,importDrawing} from './svg-dom.mjs';
import {mountWeightBrush} from './modeling-weight-brush.mjs';
import {appendFormGrid} from './modeling-form-grid.mjs';
import {localFormPreview} from './modeling-form-preview.mjs';

const html=(tag,text)=>{const n=document.createElement(tag);if(text)n.textContent=text;return n;};
const opt=(id,label=id)=>{const n=html('option',String(label));n.value=id;return n;};
const matrix=s=>[s.a,s.b,s.c,s.d,s.e,s.f];
const rounded=n=>Math.round(n*1000)/1000;

function camera(points) {
  const xs=points.map(p=>p[0]),ys=points.map(p=>p[1]);
  const x=Math.min(...xs),y=Math.min(...ys),w=Math.max(...xs)-x,h=Math.max(...ys)-y;
  const pad=Math.max(w,h,10)*.18;
  return [x-pad,y-pad,Math.max(w,1)+2*pad,Math.max(h,1)+2*pad];
}

// Isolated rest view keeps duplicate artwork IDs outside the playback document.
// A drag ends in one ordinary document command. Pointer cancellation restores the handle.
export function mountModelingCanvas({host,model,dispatch,notify,precision,frameRate},selection) {
  const panel=html('details'),summary=html('summary','图上编辑骨点与网格'),controls=html('div');
  controls.dataset.modelTool='skin:mesh';panel.dataset.modelTool='skin:mesh';
  const view=html('div'),axes=html('div'),vertexLabel=html('output'),bone=html('select'),weight=html('input'),paint=html('button','设置顶点权重');
  view.style.cssText='position:relative;width:100%;height:210px;touch-action:none;background:#fff;border:1px solid #d4d3cb;overflow:hidden';
  const shadow=view.attachShadow({mode:'open'}),help=html('small','拖动端点调整骨骼，或拖动选中形状的网格顶点。');
  bone.setAttribute('aria-label','权重骨骼');weight.setAttribute('aria-label','顶点骨权重');
  weight.type='number';weight.min='0';weight.max='1';weight.step='.05';
  const influences=html('output');influences.setAttribute('aria-label','当前顶点的影响骨');
  controls.append(vertexLabel,bone,weight,paint,influences);panel.append(summary,axes,view,controls,help);host.append(panel);
  const fit=precision?.(view,'骨点与网格大图');
  let previous='',chosen=0,positions=[],root,overlay,unitSize=1,currentId='';
  const state=()=>selection();
  const redraw=()=>{previous='';refresh();};
  const brush=mountWeightBrush(controls,{model,frameRate,current:()=>state().item,bone:()=>bone.value,chosen:()=>chosen,dispatch,notify,redraw});
  const safe=fn=>async(...args)=>{try{await fn(...args);}catch(e){notify(e.message);previous='';refresh();}};
  function weights() {
    const {kind,item}=state();controls.hidden=kind!=='skin'||!item?.mesh;
    if (controls.hidden) return;
    vertexLabel.textContent='顶点 '+chosen;
    const list=normalizedWeights(vertexWeights(item,chosen));
    weight.value=rounded(list[bone.value]??0);
    influences.textContent=Object.entries(list).filter(([,w])=>w>0).sort((a,b)=>b[1]-a[1])
      .map(([id,w])=>id+' '+rounded(100*w)+'%').join(' · ')||'此顶点没有骨权重';
    brush.refresh(item);
  }
  bone.onchange=redraw;
  paint.onclick=safe(async()=>{await dispatch({op:'skin.weight',id:state().item.id,vertex:chosen,bone:bone.value,weight:weight.valueAsNumber});refresh();});
  function drag(circle,start,index,build,preview) {
    circle.style.cursor='grab';circle.setAttribute('data-handle',index);
    circle.addEventListener('pointerdown',event=>{
      if (event.button!==0||!event.isPrimary) return;
      event.preventDefault();
      if (Number.isInteger(index)){chosen=index;weights();}
      const local=p=>{const q=new DOMPoint(p.clientX,p.clientY).matrixTransform(root.getScreenCTM().inverse());return [q.x,q.y];};
      const initial=local(event),revision=model().revision;let last=start;
      const move=e=>{if(e.pointerId!==event.pointerId)return;const p=local(e);last=[start[0]+p[0]-initial[0],start[1]+p[1]-initial[1]];
        circle.setAttribute('cx',last[0]);circle.setAttribute('cy',last[1]);preview?.(last);};
      const finish=safe(async e=>{
        if(e&&e.pointerId!==event.pointerId)return;
        release();circle.removeEventListener('pointermove',move);circle.removeEventListener('pointerup',finish);
        if (e&&Math.hypot(last[0]-start[0],last[1]-start[1])>1e-5) await dispatch({...build(last),expectRevision:revision});
        previous='';refresh();
      });
      const release=captureEdit(circle,event,()=>finish());
      circle.addEventListener('pointermove',move);circle.addEventListener('pointerup',finish);
    });
  }
  function dot(p,index,cmd,preview) {
    const circle=element('circle',{cx:p[0],cy:p[1],r:unitSize*4.5,'data-marker':4.5,fill:index===chosen?'#d7652b':'#007d89',stroke:'#fff','vector-effect':'non-scaling-stroke','stroke-width':1.2});
    overlay.append(circle);if(cmd)drag(circle,p,index,cmd,preview);return circle;
  }
  function projectView(points) {
    const box=camera(points);
    fit?.(box,'精修 · '+state().item.id);root.setAttribute('viewBox',box.join(' '));
    unitSize=Math.max(box[2]/Math.max(view.clientWidth,64),box[3]/Math.max(view.clientHeight,64));
  }
  keepMarkerSize(view,()=>overlay);
  function drawBone(item,m) {
    // Constraints and parameter drivers belong to the posed skeleton, not to the bind editor.
    const {world:rest,signs:axisSigns}=restBoneFrames(m.rig.bones);
    const tip=at(rest.get(item.id),[item.length,0]),base=at(rest.get(item.id),[0,0]),parent=rest.get(item.parent)??unit;
    projectView([base,tip]);overlay.append(element('line',{x1:base[0],y1:base[1],x2:tip[0],y2:tip[1],stroke:'#067780','vector-effect':'non-scaling-stroke','stroke-width':3}));
    dot(base,'root',p=>{const [x,y]=at(invert(parent),p).map(rounded);return {op:'skeleton.set',value:{...item,x,y}};});
    dot(tip,'tip',p=>{
      const axes=inheritedAxes(parent,item.inherit,axisSigns.get(item.parent)),v=localDirection(axes,item,p[0]-base[0],p[1]-base[1]);
      const sx=item.scaleX??1,length=Math.hypot(...v)/Math.abs(sx),angle=item.angle+shortest(bearing(v)-(sx<0?180:0)-item.angle);
      return {op:'skeleton.set',value:{...item,length:rounded(length),angle:rounded(angle)}};});
  }
  function drawCurve(item){
    projectView(item.spine);
    overlay.append(element('polyline',{points:item.spine.map(p=>p.join(',')).join(' '),fill:'none',stroke:'#067780','vector-effect':'non-scaling-stroke','stroke-width':1.7}));
    item.spine.forEach((p,i)=>dot(p,i,q=>({op:'curve.set',value:{...item,spine:item.spine.map((v,j)=>j===i?q.map(rounded):v)}})));
  }
  function selectAxes(item) {
    axes.replaceChildren();
    if (currentId!==item.id) positions=[];
    currentId=item.id;
    item.axes.forEach((axis,i)=>{
      const field=html('label',axis.parameter),input=html('select');
      input.setAttribute('aria-label',axis.parameter);
      axis.keys.forEach(v=>input.append(opt(v)));input.value=axis.keys.includes(positions[i])?positions[i]:axis.keys[0];
      positions[i]=Number(input.value);input.onchange=()=>{positions[i]=Number(input.value);previous='';refresh();};
      field.append(input);axes.append(field);
    });
    positions.length=item.axes.length;
    appendFormGrid(axes,item,positions,{
      choose:at=>{positions=at;redraw();},
      apply:safe(()=>dispatch({op:'pose',values:Object.fromEntries(item.axes.map((a,i)=>[a.parameter,positions[i]]))})),
      clear:safe(async()=>{await dispatch({op:'form.key',id:item.id,at:[...positions],value:null});redraw();})
    });
    return item.keys.find(k=>k.at.every((v,i)=>positions[i]===v))?.value??{};
  }
  function drawFormCage(item,m,skin,value,toRoot){
    const f=localFormPreview(root,m,item,skin,positions,value,toRoot);
    projectView(f.points);
    const lines=element('path',{fill:'none',stroke:'#067780','vector-effect':'non-scaling-stroke','stroke-width':1.25,'pointer-events':'none'});overlay.append(lines);
    const handles=f.points.map((p,i)=>dot(p,i,f.drawable?q=>f.command(i,q):null,q=>paint(f.move(i,q))));
    function paint(points){
      lines.setAttribute('d',skin.mesh.triangles.map(t=>'M'+t.map(i=>points[i].join(',')).join('L')+'Z').join(''));
      handles.forEach((h,i)=>{h.setAttribute('cx',points[i][0]);h.setAttribute('cy',points[i][1]);});
    }
    paint(f.points);
    if(!f.drawable)axes.append(html('small','此格点的缩放为零，请先恢复非零缩放再拖动控制点。'));
  }
  function drawSurface(kind,item,m) {
    const skin=(m.rig.skins??[]).find(s=>s.target===item.target),n=root.getElementById(item.target);
    const localToRoot=matrix(root.getScreenCTM().inverse().multiply(n.getScreenCTM())),rootToLocal=invert(localToRoot);
    const value=kind==='form'?selectAxes(item):{};
    if(kind==='form'&&skin?.mesh){drawFormCage(item,m,skin,value,localToRoot);return;}
    const local=skin?.mesh?.vertices??[item.pivot??[0,0]];
    const vertices=local.map(p=>at(localToRoot,p));
    if (skin?.mesh) projectView(vertices);else {
      const box=n.getBBox();projectView([[box.x,box.y],[box.x+box.width,box.y+box.height]].map(p=>at(localToRoot,p)).concat(vertices));
    }
    if (skin?.mesh) {
      const d=skin.mesh.triangles.map(t=>'M'+t.map(i=>vertices[i].join(',')).join('L')+'Z').join('');
      overlay.append(element('path',{d,fill:'none',stroke:'#067780','vector-effect':'non-scaling-stroke','stroke-width':1.25,'pointer-events':'none'}));
    }
    vertices.forEach((p,i)=>dot(p,i,q=>{
      const point=at(rootToLocal,q).map(rounded);
      if (kind==='skin') {
        const vs=local.map((a,j)=>i===j?point:a);return {op:'skin.set',value:{...item,mesh:{...skin.mesh,vertices:vs}}};
      }
      return {op:'form.set',value:{...item,pivot:point}};
    }));
    if(kind==='skin')brush.mount(root,overlay,localToRoot,item);
  }
  function refresh() {
    const {kind,item}=state();
    panel.hidden=!item||!['skeleton','skin','form','curve'].includes(kind)||(kind==='skin'&&!item.mesh);
    if(panel.hidden||!panel.open){brush.clear();previous='';return;}
    const m=model(),stamp=[m.revision,kind,item.id].join('/');if(stamp===previous)return;previous=stamp;
    brush.clear();
    const prior=bone.value;bone.replaceChildren(...(m.rig.bones??[]).map(b=>opt(b.id)));if ([...bone.options].some(o=>o.value===prior))bone.value=prior;
    root=importDrawing(shadow,m.source.svg,m.view,m.resources,kind==='form');
    overlay=element('g',{'data-model-handles':'true'});root.append(overlay);axes.replaceChildren();
    chosen=Math.min(chosen,Math.max(0,(item.mesh?.vertices.length??1)-1));
    if(kind==='skeleton')drawBone(item,m);else if(kind==='curve')drawCurve(item);else drawSurface(kind,item,m);
    weights();
  }
  refresh.observe=brush.observe;
  refresh.open=()=>{panel.open=true;redraw();};
  panel.addEventListener('toggle',refresh);return refresh;
}
