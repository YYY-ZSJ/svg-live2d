import {cageBounds} from './skin-extend.mjs';

const tag=(kind,text)=>{const el=document.createElement(kind);if(text)el.textContent=text;return el;};
function field(host,title,el){const label=tag('label',title);el.setAttribute('aria-label',title);label.append(el);host.append(label);return el;}

export function mountTopologyPanel(host,{dispatch,notify,inspectGeometry,observe}){
  const panel=tag('details');panel.append(tag('summary','编辑网格拓扑与诊断翻折'));host.append(panel);
  const face=field(panel,'要编辑的网格三角形',tag('select')),edge=field(panel,'所选三角形的边',tag('select'));
  const v=field(panel,'材质插值顶点',tag('select')),report=tag('output');report.setAttribute('aria-label','网格翻折诊断');
  report.style.whiteSpace='pre-line';let item;
  function edges(){
    const prev=edge.value,t=item?.mesh.triangles[Number(face.value)]??[];
    edge.replaceChildren(...t.map((a,i)=>new Option([a,t[(i+1)%3]].join(' ↔ '),[a,t[(i+1)%3]].join(','))));
    if([...edge.options].some(o=>o.value===prev))edge.value=prev;
  }
  face.onchange=edges;
  function action(title,build){
    const button=tag('button',title);panel.append(button);
    button.onclick=async()=>{try{await dispatch({op:'skin.topology',id:item.id,...build()});}catch(e){notify(e.message);}};return button;
  }
  const pair=()=>edge.value.split(',').map(Number),index=()=>Number(face.value);
  action('在面中心细分',()=>({action:'splitFace',triangle:index()}));
  action('平分所选网格边',()=>({action:'splitEdge',edge:pair()}));
  action('更换网格对角线',()=>({action:'flip',edge:pair()}));
  action('三角形绘制提前',()=>({action:'moveFace',triangle:index(),to:index()-1}));
  action('三角形绘制推后',()=>({action:'moveFace',triangle:index(),to:index()+1}));
  const bounds=field(panel,'扩边后的局部范围（x y 宽 高）',tag('input'));
  action('保留原顶点并扩展网格',()=>({action:'extend',bounds:bounds.value.trim().split(/[\s,]+/).map(Number)}));
  const release=action('独立编辑此细分点',()=>({action:'release',vertex:Number(v.value)}));
  action('按当前姿态修复可翻边的折叠',()=>{
    const values=inspectGeometry?.().modeling?.meshes?.[item.target]?.vertices;
    if(!values)throw Error('请先播放或预览需要修复的姿态');
    return {action:'repair',posed:values};
  });
  panel.append(report);
  function status(r){
    if(panel.hidden||!panel.open||!item)return;
    const folds=r?.modeling?.foldDetails?.[item.target]??[],coord=p=>p.map(n=>+n.toFixed(2)).join(', ');
    const text=[`${item.mesh.vertices.length} 个顶点，${item.mesh.triangles.length} 个三角形，当前 ${folds.length} 处翻折`,
      ...folds.map(f=>'面 '+f.index+' · 原位置 ('+coord(f.restCenter)+') · 当前 ('+coord(f.posedCenter)+') · 有向面积比 '+f.areaRatio.toFixed(3))].join('\n');
    if(report.textContent!==text)report.textContent=text;
  }
  panel.ontoggle=()=>status(observe());
  return {refresh(kind,next){
    panel.hidden=kind!=='skin'||!next?.mesh;if(panel.hidden){item=null;return;}
    if(item===next){status(observe());return;}item=next;
    const prev=Number(face.value);face.replaceChildren(...item.mesh.triangles.map((t,i)=>new Option(i+' · '+t.join(', '),String(i))));
    face.value=String(Math.min(prev,item.mesh.triangles.length-1));edges();
    bounds.value=cageBounds(item.mesh.vertices).join(' ');
    v.replaceChildren(...(item.mesh.refinements??[]).map(r=>new Option(String(r.vertex),String(r.vertex))));release.disabled=!v.options.length;status(observe());
  },observe:status};
}
