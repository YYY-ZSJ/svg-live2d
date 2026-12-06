import {element} from './svg-dom.mjs';
import {restImage} from './structure-rest-image.mjs';
import {inspectSourceStrokes} from './source-stroke.mjs';

export function mountContourPanel(host,{model,selected,dispatch,notify}){
  const panel=document.createElement('details');host.append(panel);
  panel.innerHTML='<summary>检查复合路径的填色和孔洞</summary><label>原稿路径<input data-contour-id></label><button data-contour-pick>取画布所选路径</button><label>子路径序号（从 0 起）<input data-contour-index type="number" min="0" step="1" value="0"></label><label>测量长边像素<input type="number" data-contour-size min="16" max="2048" value="768"></label><label>新绘片 ID（试分离时填写）<input data-contour-new></label><button data-contour-run>测量这条子路径</button><output aria-live="polite"></output><div data-contour-view></div><button data-contour-apply disabled>保存为独立绘片</button>';
  const field=panel.querySelector('[data-contour-id]'),index=panel.querySelector('[data-contour-index]');
  const run=panel.querySelector('[data-contour-run]'),output=panel.querySelector('output'),display=panel.querySelector('[data-contour-view]');
  const newId=panel.querySelector('[data-contour-new]'),apply=panel.querySelector('[data-contour-apply]');
  let observed=null,revision=-1,generation=0,command=null;
  const clear=()=>{generation++;command=null;apply.disabled=true;output.textContent='';display.replaceChildren();};
  const size=panel.querySelector('[data-contour-size]');
  field.oninput=index.oninput=newId.oninput=size.oninput=clear;
  apply.onclick=async()=>{const edit=command;if(edit){clear();try{await dispatch(edit);}catch(e){notify(e.message);}}};
  panel.querySelector('[data-contour-pick]').onclick=()=>{clear();field.value=selected()??'';};
  run.onclick=async()=>{
    clear();const token=generation,m=model(),at=m.revision;run.disabled=true;
    try{
      const splitId=newId.value.trim(),result=await inspectSourceStrokes(m,{contour:field.value.trim(),subpath:index.valueAsNumber,pixelSize:size.valueAsNumber,...(splitId?{splitId}:{})});
      if(token!==generation||model()!==m||model().revision!==at)return;
      const {grid,counts}=result,[x,y,w,h]=m.view;
      output.textContent='原路径有 '+result.subpathCount+' 条子路径。临时移除所选轮廓后，蓝色为少画 '+counts.lost+' 像素，橙色为新画 '+counts.added+' 像素，紫色为其他画色变化 '+counts.changed+' 像素。';
      if(result.separation){
        command=result.separation.command;apply.disabled=!command;
        output.textContent+=command?' 试分离后整图静止峰差 '+result.separation.peak.toFixed(2)+'/255。新绘片可独立绑定。':
          ' '+result.separation.reason+(result.separation.overTolerance?'，超差 '+result.separation.overTolerance+' 像素。':'。');
      }
      const preview=element('svg',{width:'100%',height:220,viewBox:m.view.join(' '),'aria-label':'原画上的子路径贡献'});
      preview.append(element('image',{x,y,width:w,height:h,href:restImage(m),preserveAspectRatio:'none'}),
        element('image',{x:grid.x,y:grid.y,width:grid.w*grid.step,height:grid.h*grid.step,href:result.overlay,preserveAspectRatio:'none'}));
      display.replaceChildren(preview);
    }catch(e){if(token===generation)notify(e.message);}finally{run.disabled=false;}
  };
  return ()=>{const m=model();if(observed!==m||revision!==m.revision){clear();observed=m;revision=m.revision;}};
}
