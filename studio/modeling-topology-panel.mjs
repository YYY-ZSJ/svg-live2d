import {defaultMinimumRatio} from './skin-fold-guard.mjs';
import {cageBounds} from './skin-extend.mjs';
import {mountRetopology} from './retopology-panel.mjs';

const tag=(kind,text)=>{const el=document.createElement(kind);if(text)el.textContent=text;return el;};
function field(host,title,el){const label=tag('label',title);el.setAttribute('aria-label',title);label.append(el);host.append(label);return el;}

export function mountTopologyPanel(host,options){
  const {dispatch,notify,inspectGeometry,observe}=options;
  const panel=tag('details');
  panel.dataset.modelTool='skin:mesh';panel.dataset.keywords='网格 防翻 检查 加密 三角形';
  panel.append(tag('summary','编辑网格拓扑与诊断翻折'));host.append(panel);
  const updateRemesh=mountRetopology(panel,options);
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
  const minArea=field(panel,'弯折最小面积比',tag('input')),pins=field(panel,'固定点序号（逗号分隔）',tag('input'));
  minArea.type='number';minArea.min='.001';minArea.max='.5';minArea.step='.01';
  const joint=field(panel,'圆弧弯折子骨 ID（可选）',tag('input')),span=field(panel,'弯折两侧切线长度',tag('input'));
  span.type='number';span.min='0';span.step='any';
  const protect=tag('button','启用或更新防翻'),remove=tag('button','停用防翻');
  panel.append(protect,remove,report);
  for(const button of [protect,remove])button.onclick=async()=>{
    try{
      const value={...item};
      if(button===remove)delete value.foldGuard;
      else value.foldGuard={minRatio:minArea.valueAsNumber,pins:pins.value.split(/[,，\s]+/).filter(Boolean).map(Number)};
      if(button===protect&&joint.value.trim())value.foldGuard.joint={bone:joint.value.trim(),span:span.valueAsNumber};
      await dispatch({op:'skin.set',value});
    }catch(error){notify(error.message);}
  };
  function status(r){
    if(panel.hidden||!panel.open||!item)return;
    const folds=r?.modeling?.foldDetails?.[item.target]??[],coord=p=>p.map(n=>+n.toFixed(2)).join(', ');
    const guard=r?.modeling?.meshes?.[item.target]?.guard;
    const plane=r?.modeling?.meshes?.[item.target]?.projection;
    const text=[`${item.mesh.vertices.length} 个顶点，${item.mesh.triangles.length} 个三角形，当前 ${folds.length} 处翻折`,
      ...(plane?.edgeOn?['侧向投影使 '+plane.collapsed+' 个面压成直线，当前帧无法逆向修形']:plane?.mirrored?['显示背面，按投影前的方向检查翻折']:[]),
      ...(guard?['防翻前 '+guard.before+' 处 · 最小面积比 '+guard.minimumAfter.toFixed(3)+' · 最大修正 '+guard.maxDisplacement.toFixed(2)+
        (guard.recoverySteps?' · 联合修复 '+guard.recoverySteps+' 步，请复核轮廓':'')+
        (guard.unresolved.length?' · 未达到面积阈值的面 '+guard.unresolved.join('、'):'')]:[]),
      ...folds.map(f=>'面 '+f.index+' · 原位置 ('+coord(f.restCenter)+') · 当前 ('+coord(f.posedCenter)+') · 有向面积比 '+f.areaRatio.toFixed(3))].join('\n');
    if(report.textContent!==text)report.textContent=text;
  }
  panel.ontoggle=()=>status(observe());
  return {refresh(kind,next){
    updateRemesh(kind==='skin'?next:null);
    panel.hidden=kind!=='skin'||!next?.mesh;if(panel.hidden){item=null;return;}
    if(item===next){status(observe());return;}item=next;
    const prev=Number(face.value);face.replaceChildren(...item.mesh.triangles.map((t,i)=>new Option(i+' · '+t.join(', '),String(i))));
    face.value=String(Math.min(prev,item.mesh.triangles.length-1));edges();
    joint.value=item.foldGuard?.joint?.bone??'';span.value=item.foldGuard?.joint?.span??'';
    minArea.value=item.foldGuard?.minRatio??defaultMinimumRatio;pins.value=item.foldGuard?.pins?.join(', ')??'';remove.disabled=!item.foldGuard;
    bounds.value=cageBounds(item.mesh.vertices).join(' ');
    v.replaceChildren(...(item.mesh.refinements??[]).map(r=>new Option(String(r.vertex),String(r.vertex))));release.disabled=!v.options.length;status(observe());
  },observe:status};
}
