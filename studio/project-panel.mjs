import {blankProject} from './project-settings.mjs';
import {vectorArtIssues} from '../svg-live2d/template/vector-art.mjs';
import {svgSupport} from './svg-support.mjs';
export function mountProjectPanel({host,model,dispatch,saveAs,notify,capabilities,benchmark}) {
  const el=document.createElement('details');
  el.innerHTML='<summary>工程与画幅</summary><label>工程名<input data-title></label><label>观察画幅 · x y 宽 高<input data-camera></label><button data-set>应用工程设置</button><button data-full>显示完整 SVG</button><button data-new>下载此尺寸的空白工程</button>';
  host.append(el);const field=n=>el.querySelector('[data-'+n+']');
  const label=document.createElement('label'),commands=document.createElement('select'),usage=document.createElement('code');
  label.textContent='查询命令字段';label.append(commands);el.append(label,usage);
  for(const c of capabilities().commands)commands.add(new Option(c.group+' · '+c.op,c.op));
  commands.onchange=()=>{const c=capabilities(commands.value);usage.textContent=[c.op,...c.fields].join(' ');};commands.onchange();
  const measure=document.createElement('button');measure.textContent='测量当前画幅的回放性能';el.append(measure);
  measure.onclick=async()=>{measure.disabled=true;try{
    const result=await benchmark();
    const {medianMs,p95Ms}=result.frameInterval;
    notify(result.renderer.toUpperCase()+' · 帧间隔中位数 '+medianMs.toFixed(1)+' ms · P95 '+p95Ms.toFixed(1)+' ms');
    saveAs(model().title+'.performance.json',JSON.stringify(result,null,2),'application/json');
  }catch(e){notify(e.message);}finally{measure.disabled=false;}};
  const inspect=document.createElement('button'),issues=document.createElement('ul');
  inspect.textContent='检查当前 SVG 的编辑与回放限制';el.append(inspect,issues);
  inspect.onclick=()=>{
    const report=svgSupport(model());issues.replaceChildren();
    if(!report.issues.length){issues.textContent='当前检查未发现受限项';return;}
    for(const issue of report.issues){const li=document.createElement('li');li.textContent=(issue.id??issue.path)+' · '+issue.message+(issue.uri?' · '+issue.uri:'');issues.append(li);}
  };
  const audit=document.createElement('button');
  audit.textContent='检查纯矢量母版';el.insertBefore(audit,issues);
  audit.onclick=()=>{
    const found=vectorArtIssues(model().source,model().provenance);
    issues.replaceChildren();
    if(!found.length){issues.textContent='资源检查通过。请对照原图和四倍细节，试改路径节点与独立阴影并撤销，再检查归属、遮挡、绑定和组合极限。';return;}
    for(const {at,reason} of found){const li=document.createElement('li');li.textContent=at+' · '+reason;issues.append(li);}
  };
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
