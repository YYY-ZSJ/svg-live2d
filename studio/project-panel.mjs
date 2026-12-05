import {blankProject} from './project-settings.mjs';
export function mountProjectPanel({host,model,dispatch,saveAs,notify}) {
  const el=document.createElement('details');
  el.innerHTML='<summary>工程与画幅</summary><label>工程名<input data-title></label><label>观察画幅 · x y 宽 高<input data-camera></label><button data-set>应用工程设置</button><button data-full>显示完整 SVG</button><button data-new>下载此尺寸的空白工程</button>';
  host.append(el);const field=n=>el.querySelector('[data-'+n+']');
  function refresh(){field('title').value=model().title;field('camera').value=model().view.join(' ');}
  const coords=()=>field('camera').value.trim().split(/[\s,]+/).map(Number);
  const run=fn=>async()=>{try{await fn();}catch(e){notify(e.message);}};
  field('set').onclick=run(()=>dispatch({op:'project.set',title:field('title').value,view:coords()}));
  field('full').onclick=run(()=>{const a=model().source.svg[1];
    const view=a.viewBox?a.viewBox.trim().split(/[\s,]+/).map(Number):[0,0,parseFloat(a.width),parseFloat(a.height)];
    return dispatch({op:'project.set',view});});
  field('new').onclick=run(()=>{const [,,w,h]=coords(),m=blankProject(field('title').value+' · 新工程',w,h);
    saveAs(m.title+'.svgrig.json',JSON.stringify(m),'application/json');});
  refresh();return refresh;
}
