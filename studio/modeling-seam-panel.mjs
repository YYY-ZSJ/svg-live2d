import {element} from './svg-dom.mjs';
import {withRestSurfaces} from './capture-dom.mjs';
import {pairBoundary} from './seam-match.mjs';
import {seamBrush} from './seam-brush.mjs';

function edgePicker(host,caption,brush,side,changed){
  const label=document.createElement('label'),select=document.createElement('select'),edge=document.createElement('input');
  const view=element('svg',{'aria-label':caption+'静止网格',role:'img'}),clear=document.createElement('button');
  select.setAttribute('aria-label',caption+'表面');edge.setAttribute('aria-label',caption+'边点序号');
  clear.textContent='清除'+caption+'边点';view.style.cssText='width:100%;height:102px;background:#fff;border:1px solid #bbb';
  label.append(caption,select,edge);host.append(label,view,clear);
  let list=[];
  const geometry=()=>({mesh:list.find(s=>s.id===select.value)?.mesh,ids:JSON.parse(edge.value)});
  const palette=brush.connect(view,side,geometry,draw);
  function draw(){
    view.replaceChildren();const mesh=list.find(s=>s.id===select.value)?.mesh;if(!mesh)return;
    const pts=mesh.vertices,xs=pts.map(p=>p[0]),ys=pts.map(p=>p[1]),l=Math.min(...xs),t=Math.min(...ys),w=Math.max(...xs)-l,h=Math.max(...ys)-t,pad=Math.max(w,h)*.08;
    view.setAttribute('viewBox',[l-pad,t-pad,w+2*pad,h+2*pad].join(' '));
    const path=mesh.triangles.map(s=>'M'+s.map(v=>pts[v].join(',')).join('L')+'Z').join('');
    view.append(element('path',{d:path,fill:'none',stroke:'#aebcbd','stroke-width':pad*.07}));
    let chosen=[];try{const ids=JSON.parse(edge.value);if(Array.isArray(ids))chosen=ids.filter(i=>Array.isArray(pts[i]));}catch{}
    if(chosen.length)view.append(element('polyline',{points:chosen.map(i=>pts[i].join(',')).join(' '),fill:'none',stroke:'#b76022','stroke-width':pad*.28}));
    const colors=palette(chosen);
    pts.forEach(([cx,cy],i)=>{
      const dot=element('circle',{cx,cy,r:pad*.35,fill:colors.get(i)?.color??(chosen.includes(i)?'#b44e19':'#246b68'),'data-edge-vertex':i}),hint=element('title');
      hint.textContent='顶点 '+i+(colors.has(i)?' · '+colors.get(i).value:'');dot.append(hint);dot.style.cursor='pointer';
      dot.onclick=()=>{if(!brush.selecting())return;changed();edge.value=JSON.stringify([...chosen,i]);draw();};view.append(dot);
    });
  }
  select.onchange=()=>{edge.value='[]';changed(true);draw();};edge.oninput=draw;clear.onclick=()=>{changed();edge.value='[]';draw();};
  return {read:()=>({id:select.value,points:JSON.parse(edge.value)}),load(skins,id,ids){
    list=skins;select.replaceChildren(...skins.map(s=>new Option(s.id+' · '+s.target,s.id)));select.value=id??skins[0]?.id??'';
    edge.value=JSON.stringify(ids??[]);draw();
  }};
}

export function mountSeamPanel(host,{model,dispatch,notify,onSave,preview,exportPose,observe:report}){
  const box=document.createElement('details'),title=document.createElement('summary');
  box.dataset.modelTool='seam';box.dataset.keywords='Glue 胶水 双向粘合 缝合 自动配边';
  title.textContent='绑定两片表面的共享边';box.append(title);host.append(box);
  const input=(caption,kind)=>{const label=document.createElement('label'),e=document.createElement('input');e.type=kind;e.setAttribute('aria-label',caption);
    label.append(caption,e);box.append(label);return e;};
  const id=input('接缝 ID','text'),brush=seamBrush(box,input,notify,changed);
  const source=edgePicker(box,'来源',brush,'source',changed),target=edgePicker(box,'跟随',brush,'target',changed);
  const auto=document.createElement('button'),message=document.createElement('small');
  auto.textContent='自动配对静止外边';box.append(auto,message);
  const radius=input('邻近材料影响半径','number');
  const strength=input('整体贴合强度','number'),parameter=input('强度参数 ID（可选）','text');
  strength.min='0';strength.max='1';strength.step='0.01';
  radius.min='0';radius.step='any';const apply=document.createElement('button'),output=document.createElement('output');
  const tryOn=document.createElement('button'),back=document.createElement('button');
  tryOn.textContent='试摆接缝';back.textContent='退出接缝试摆';back.disabled=true;
  apply.textContent='保存共享边';output.setAttribute('aria-label','当前接缝误差');box.append(tryOn,back,apply,output);
  let current,stamp,owner,draft,plan;
  function changed(selection=false){
    const active=draft;draft=null;back.disabled=true;active?.cancel();
    if(selection===true&&plan){
      const a=source.read().id,b=target.read().id,skins=model().rig.skins.filter(s=>s.mesh);
      plan=null;message.textContent='已更换表面，请重新配对。';
      source.load(skins,a);target.load(skins,b);
    }
  }
  box.addEventListener('input',()=>changed());
  back.onclick=()=>changed();
  const refresh=(kind,item,force=false)=>{
    box.hidden=kind!=='seam';current=item;
    if(box.hidden||!box.open){changed();return;}
    const m=model(),signature=JSON.stringify([m.revision,item?.id]);
    if(m===owner&&signature===stamp&&!force)return;
    changed();owner=m;stamp=signature;plan=null;message.textContent='重合轮廓的点数可以不同。多段时先点来源上的一个边点。';
    const skins=(m.rig.skins??[]).filter(s=>s.mesh);let i=1;while(m.rig.sharedEdges?.some(s=>s.id==='seam-'+i))i++;
    brush.load(item);id.value=item?.id??'seam-'+i;source.load(skins,item?.source,item?.sourceEdge);target.load(skins,item?.target??skins[1]?.id,item?.targetEdge);
    parameter.value=item?.parameter??'';strength.value=item?.strength??1;
    radius.value=item?.radius??0;apply.disabled=auto.disabled=tryOn.disabled=skins.length<2;
  };
  const act=fn=>async()=>{try{await fn();}catch(e){message.textContent=e.message;notify(e.message);}};
  auto.onclick=act(()=>{
    changed();const m=model(),a=source.read(),b=target.read(),rows=m.rig.skins.filter(s=>s.mesh);
    const result=withRestSurfaces(m,records=>{
      const surface=key=>records.find(r=>!r.link&&r.skin?.id===key);
      const x=surface(a.id),y=surface(b.id);
      if(!x||!y)throw Error('找不到静止表面，请重新选择两片网格');
      return pairBoundary(x.skin,y.skin,x.root,y.root,a.points[0]);
    });
    const {sourceEdge,targetEdge,commands}=result;
    const painted=Object.values(brush.read()).some(Array.isArray);
    if(painted&&(JSON.stringify(sourceEdge)!==JSON.stringify(a.points)||JSON.stringify(targetEdge)!==JSON.stringify(b.points)))
      throw Error('自动配对会更改已经涂权的边点。请保留原配对或清空权重后重新配对。');
    const shapes=rows.map(s=>{
      const split=commands.find(c=>c.id===s.id);return split?{...s,mesh:split.mesh}:s;
    });
    const add=commands.reduce((n,c)=>n+c.mesh.vertices.length-rows.find(s=>s.id===c.id).mesh.vertices.length,0);
    plan={commands,revision:m.revision};
    source.load(shapes,a.id,sourceEdge);target.load(shapes,b.id,targetEdge);
    message.textContent='配对 '+sourceEdge.length+' 个截点，将补 '+add+' 个顶点。保存前可试摆和涂权。';
  });
  function command(){
    const a=source.read(),b=target.read();
    const value={id:id.value,source:a.id,target:b.id,sourceEdge:a.points,targetEdge:b.points,radius:radius.valueAsNumber,
      strength:strength.valueAsNumber,...(parameter.value?{parameter:parameter.value}:{}),...brush.read()};
    return {op:'batch',expectRevision:plan?.revision??model().revision,commands:[...plan?.commands??[],{op:'seam.set',value}]};
  }
  tryOn.onclick=act(()=>{
    changed();draft=preview(command(),exportPose().time);back.disabled=false;
    observe(report());
  });
  apply.onclick=act(async()=>{const name=id.value,c=command();changed();await dispatch(c);onSave(name);});
  box.ontoggle=()=>{if(box.open)refresh('seam',current,true);else changed();};
  function observe(result){
    if(box.hidden||!box.open)return;
    if(draft&&!draft.active())changed();
    const r=result?.modeling?.sharedEdges?.[draft?id.value:current?.id];
    const unit=result?.modeling?.sharedEdgeUnits==='svg'?' 画幅单位':' px';
    const text=r?`${r.segments} 段，约束前 ${+r.initialGapPx.toFixed(3)}${unit}，约束后 ${+r.finalGapPx.toFixed(5)}${unit}`:'';
    const residual=r?.residualErrorPx==null?'':' · 目标残差 '+Number(r.residualErrorPx.toFixed(5))+unit;
    const conflict=r?.priorityConflict,issue=r?.junctionIssue;
    const priority=conflict?' · '+conflict.id+' 截点 '+conflict.station+' 主导比矛盾，优先固定点，其余按均分处理':'';
    const cause=issue?.cause==='lockedPath'?'闭环限制开口':issue?.cause==='fixed'?'固定点冲突':'坐标精度不足';
    const warning=issue?' · '+issue.id+' 截点 '+issue.station+' '+cause+'，残差 '+Number(issue.error.toPrecision(5))+unit:'';
    const next=text+residual+priority+warning;
    if(output.textContent!==next)output.textContent=next;
  }
  return {refresh,observe};
}
