import {element} from './svg-dom.mjs';
import {restImage} from './structure-rest-image.mjs';
import {inspectSourceStrokes} from './source-stroke.mjs';

function surfaceSummary(r){
  const invisible=r.rows.filter(row=>!row.visible).map(row=>row.subpath);
  const detail=invisible.length?' 子路径 '+invisible.join('、')+' 在原画上未测得独立贡献，请单独确认归属。':'';
  const {visible,edge,outside,detached}=r.total;
  const status=r.reason??'试绑峰差 '+r.rest.peak.toFixed(2)+'/255。确认这些轮廓都属于主体后再应用。';
  return r.rows.length+' 条子路径，整片可见 '+visible+' px。绿色位于主体内，蓝色为半透明边缘 '+edge+
    ' px，橙色为主体外 '+outside+' px。孤立绘片越出一像素边缘 '+detached+' px。'+detail+' '+status;
}

export function mountContourPanel(host,{model,selected,dispatch,preview,restore,notify}){
  const panel=document.createElement('details');host.append(panel);
  panel.innerHTML=`<summary>检查复合路径的填色和孔洞</summary>
    <label>原稿路径<input data-contour-id></label><button data-contour-pick>取画布所选路径</button>
    <div data-contour-view></div><label>点击处的几何候选<select data-contour-candidates disabled></select></label>
    <label>子路径序号（从 0 起）<input data-contour-index type="number" min="0" step="1" value="0"></label>
    <label>测量长边像素<input type="number" data-contour-size min="16" max="2048" value="768"></label>
    <label>新绘片 ID（试分离时填写）<input data-contour-new></label><button data-contour-run>测量这条子路径</button>
    <label>整片随动的主体路径<input data-contour-owner placeholder="已有网格或曲线的原件"></label>
    <button data-contour-owner-pick>取所选主体</button> <button data-contour-group>检查整片随动</button>
    <output aria-live="polite"></output><select data-contour-report aria-label="各子路径的覆盖与可见贡献" hidden></select>
    <button data-contour-preview disabled>预览</button> <button data-contour-cancel>退出预览</button>
    <button data-contour-apply disabled>保存为独立绘片</button><button data-contour-unlink hidden>解除整片随动</button>`;
  const get=k=>panel.querySelector('[data-contour-'+k+']'),field=get('id'),index=get('index'),size=get('size');
  const run=get('run'),newId=get('new'),apply=get('apply'),choices=get('candidates'),output=panel.querySelector('output');
  const stage=element('svg',{width:'100%',height:220,'aria-label':'点击原画定位子路径'}),base=element('image',{preserveAspectRatio:'none'});
  const overlay=element('image',{preserveAspectRatio:'none','pointer-events':'none','data-contour-overlay':''});
  const marker=element('circle',{fill:'none',stroke:'#ce2253','stroke-width':1.5,'vector-effect':'non-scaling-stroke','pointer-events':'none',display:'none'});
  stage.append(base,overlay,marker);stage.style.cursor='crosshair';get('view').append(stage);
  const owner=get('owner'),group=get('group'),report=get('report'),unlink=get('unlink'),trial=get('preview');
  const linked=()=>model().rig.meshLinks?.find(l=>l.target===field.value.trim()&&l.evidence?.basis==='rest-svg-surface-overlap');
  let observed,revision,generation=0,command;
  function clear(clearChoices=true){
    generation++;command=null;apply.disabled=trial.disabled=true;output.textContent='';overlay.removeAttribute('href');
    report.hidden=true;report.replaceChildren();unlink.hidden=!linked();apply.textContent='保存为独立绘片';
    if(clearChoices){choices.replaceChildren();choices.disabled=true;marker.setAttribute('display','none');}
  }
  function refresh(){
    const m=model();
    if(!panel.open||observed===m&&revision===m.revision)return;
    observed=m;revision=m.revision;clear();stage.setAttribute('viewBox',m.view.join(' '));
    const [x,y,width,height]=m.view;
    marker.setAttribute('r',Math.max(width,height)*.012);
    for(const [k,v] of Object.entries({x,y,width,height,href:restImage(m)}))base.setAttribute(k,v);
  }
  panel.addEventListener('toggle',refresh);
  owner.oninput=field.oninput=index.oninput=size.oninput=()=>clear();newId.oninput=()=>clear(false);
  get('pick').onclick=()=>{field.value=selected()??'';clear();};
  get('owner-pick').onclick=()=>{owner.value=selected()??'';clear();};
  trial.onclick=async()=>{try{if(command)await preview(command);}catch(e){notify(e.message);}};
  get('cancel').onclick=restore;
  unlink.onclick=async()=>{
    const link=linked();if(!link)return;
    try{await dispatch({op:'meshLink.remove',id:link.id,expectRevision:model().revision});}catch(e){notify(e.message);}
  };
  choices.onchange=()=>{clear(false);index.value=choices.value;};
  apply.onclick=async()=>{const edit=command;if(edit){clear();try{await dispatch(edit);}catch(e){notify(e.message);}}};
  function target(){const id=field.value.trim()||selected();if(!id)throw Error('请先选取一条原稿路径');field.value=id;return id;}
  async function check(options,show,keepChoices=false){
    clear(!keepChoices);const token=generation,m=model(),at=m.revision;
    try{
      const r=await inspectSourceStrokes(m,{contour:target(),pixelSize:size.valueAsNumber,...options});
      if(token===generation&&model()===m&&m.revision===at)show(r);
    }catch(e){if(token===generation)notify(e.message);}
  }
  stage.onclick=e=>{
    const pt=new DOMPoint(e.clientX,e.clientY).matrixTransform(stage.getScreenCTM().inverse());
    check({point:[pt.x,pt.y]},r=>{
      const rows=r.candidates;
      marker.setAttribute('cx',pt.x);marker.setAttribute('cy',pt.y);marker.removeAttribute('display');
      choices.replaceChildren(new Option('选择子路径',''),...rows.map(v=>new Option(v.subpath+
        (v.boundaryWithinPx!==null?' · 边界 '+v.boundaryWithinPx+' px 以内':' · 轮廓内部'),String(v.subpath))));
      choices.disabled=!rows.length;choices.value=rows.length===1?String(rows[0].subpath):'';index.value=choices.value;
      output.textContent='点击处有 '+rows.length+' 个几何候选。'+(r.insideCompoundFill?'位于整条路径的填充范围。':'位于整条路径的填充范围外。')+
        (rows.length>1?' 请选择要测量的轮廓。':'');
    });
  };
  function showOverlay({grid,overlay:href}){
    for(const [k,v] of Object.entries({x:grid.x,y:grid.y,width:grid.w*grid.step,height:grid.h*grid.step,href}))overlay.setAttribute(k,v);
  }
  group.onclick=async()=>{
    group.disabled=true;
    try{await check({surfaceOwner:owner.value.trim()},r=>{
      output.textContent=surfaceSummary(r);showOverlay(r);
      report.replaceChildren(...r.rows.map(row=>new Option(row.subpath+' · 可见 '+row.visible+' · 主体外 '+row.outside+
        ' · 越出边缘 '+row.detached,row.subpath)));
      report.hidden=false;command=r.command;trial.disabled=apply.disabled=!command;
      apply.textContent='确认整片与主体随动';
    });}finally{group.disabled=false;}
  };
  report.onchange=()=>{index.value=report.value;};
  run.onclick=async()=>{
    run.disabled=true;
    const splitId=newId.value.trim();
    try{await check({subpath:index.valueAsNumber,...(splitId?{splitId}:{})},r=>{
      const {counts}=r;
      output.textContent='原路径有 '+r.subpathCount+' 条子路径。临时移除所选轮廓后，蓝色为少画 '+counts.lost+' 像素，橙色为新画 '+counts.added+' 像素，紫色为其他画色变化 '+counts.changed+' 像素。';
      if(r.separation){
        command=r.separation.command;trial.disabled=apply.disabled=!command;
        const {sharedMesh,inheritedSkin}=r.separation;
        let binding='新绘片保留父组关系，可独立绑定。';
        if(inheritedSkin)binding='新绘片将继承整件骨权重，蒙皮 ID 为 '+inheritedSkin+'。';
        if(sharedMesh)binding='新绘片与原路径共用主网格 '+sharedMesh+'，权重和形变在主网格上编辑。分开渲染可能改变边缘抗锯齿，请放大对照。';
        output.textContent+=command?' 试分离后整图静止峰差 '+r.separation.peak.toFixed(2)+'/255。'+binding+'请复核部件归属并回放动作。':
          ' '+r.separation.reason+(r.separation.overTolerance?'，超差 '+r.separation.overTolerance+' 像素。':'。');
      }
      showOverlay(r);
    },true);}finally{run.disabled=false;}
  };
  return refresh;
}
