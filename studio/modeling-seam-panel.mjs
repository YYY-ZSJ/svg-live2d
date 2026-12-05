import {element} from './svg-dom.mjs';

function edgePicker(host,caption){
  const label=document.createElement('label'),select=document.createElement('select'),edge=document.createElement('input');
  const view=element('svg',{'aria-label':caption+'静止网格',role:'img'}),clear=document.createElement('button');
  select.setAttribute('aria-label',caption+'表面');edge.setAttribute('aria-label',caption+'边点序号');
  clear.textContent='清除'+caption+'边点';view.style.cssText='width:100%;height:102px;background:#fff;border:1px solid #bbb';
  label.append(caption,select,edge);host.append(label,view,clear);
  let list=[];
  function draw(){
    view.replaceChildren();const mesh=list.find(s=>s.id===select.value)?.mesh;if(!mesh)return;
    const pts=mesh.vertices,xs=pts.map(p=>p[0]),ys=pts.map(p=>p[1]),l=Math.min(...xs),t=Math.min(...ys),w=Math.max(...xs)-l,h=Math.max(...ys)-t,pad=Math.max(w,h)*.08;
    view.setAttribute('viewBox',[l-pad,t-pad,w+2*pad,h+2*pad].join(' '));
    const path=mesh.triangles.map(s=>'M'+s.map(v=>pts[v].join(',')).join('L')+'Z').join('');
    view.append(element('path',{d:path,fill:'none',stroke:'#aebcbd','stroke-width':pad*.07}));
    let chosen=[];try{const ids=JSON.parse(edge.value);if(Array.isArray(ids))chosen=ids.filter(i=>Array.isArray(pts[i]));}catch{}
    if(chosen.length)view.append(element('polyline',{points:chosen.map(i=>pts[i].join(',')).join(' '),fill:'none',stroke:'#b76022','stroke-width':pad*.28}));
    pts.forEach(([cx,cy],i)=>{
      const dot=element('circle',{cx,cy,r:pad*.35,fill:chosen.includes(i)?'#b44e19':'#246b68','data-edge-vertex':i}),hint=element('title');
      hint.textContent='顶点 '+i;dot.append(hint);dot.style.cursor='pointer';
      dot.onclick=()=>{edge.value=JSON.stringify([...chosen,i]);draw();};view.append(dot);
    });
  }
  select.onchange=()=>{edge.value='[]';draw();};edge.oninput=draw;clear.onclick=()=>{edge.value='[]';draw();};
  return {read:()=>({id:select.value,points:JSON.parse(edge.value)}),load(skins,id,ids){
    list=skins;select.replaceChildren(...skins.map(s=>new Option(s.id+' · '+s.target,s.id)));select.value=id??skins[0]?.id??'';
    edge.value=JSON.stringify(ids??[]);draw();
  }};
}

export function mountSeamPanel(host,{model,dispatch,notify,onSave}){
  const box=document.createElement('details'),title=document.createElement('summary');title.textContent='绑定两片表面的共享边';box.append(title);host.append(box);
  const input=(caption,kind)=>{const label=document.createElement('label'),e=document.createElement('input');e.type=kind;e.setAttribute('aria-label',caption);
    label.append(caption,e);box.append(label);return e;};
  const id=input('接缝 ID','text'),source=edgePicker(box,'来源'),target=edgePicker(box,'跟随'),radius=input('邻近材料影响半径','number');
  radius.min='0';radius.step='any';const apply=document.createElement('button'),output=document.createElement('output');
  apply.textContent='保存共享边';output.setAttribute('aria-label','当前接缝误差');box.append(apply,output);
  let current,stamp;
  const refresh=(kind,item,force=false)=>{
    box.hidden=kind!=='seam';current=item;
    if(box.hidden||!box.open)return;
    const m=model(),signature=JSON.stringify([m.revision,item?.id]);if(signature===stamp&&!force)return;stamp=signature;
    const skins=(m.rig.skins??[]).filter(s=>s.mesh);let i=1;while(m.rig.sharedEdges?.some(s=>s.id==='seam-'+i))i++;
    id.value=item?.id??'seam-'+i;source.load(skins,item?.source,item?.sourceEdge);target.load(skins,item?.target??skins[1]?.id,item?.targetEdge);
    radius.value=item?.radius??0;apply.disabled=skins.length<2;
  };
  apply.onclick=async()=>{try{
    const a=source.read(),b=target.read(),name=id.value;
    await dispatch({op:'seam.set',value:{id:name,source:a.id,target:b.id,sourceEdge:a.points,targetEdge:b.points,radius:radius.valueAsNumber}});onSave(name);
  }catch(e){notify(e.message);}};
  box.ontoggle=()=>{if(box.open)refresh('seam',current,true);};
  function observe(result){
    if(box.hidden||!box.open)return;const r=result?.modeling?.sharedEdges?.[current?.id];
    const text=r?`${r.segments} 段，约束前 ${+r.initialGapPx.toFixed(3)} px，约束后 ${+r.finalGapPx.toFixed(5)} px`:'';
    if(output.textContent!==text)output.textContent=text;
  }
  return {refresh,observe};
}
