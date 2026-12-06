import {sourceFingerprint} from './source-identity.mjs';
import {element} from './svg-dom.mjs';
import {restImage} from './structure-rest-image.mjs';
import {exclusiveContinuation,visibleConnectionEnds} from './hair-continuation.mjs';
import {mountHairMaterialPanel} from './hair-material-panel.mjs';

export function mountContinuationPanel(host,{model,connection,parameter,note,dispatch,preview,notify,service}){
  const box=document.createElement('fieldset');host.append(box);
  box.innerHTML='<legend>遮挡后的发束连接</legend><div data-hair-picture></div><output></output><label>发根所在片段<select aria-label="发根所在片段"><option value="part">第一段</option><option value="owner">第二段</option></select></label><button data-hair-preview>预览续线绑定</button><button data-hair-bind>确认并绑定两段</button><button data-hair-withdraw>撤回连接及绑定</button>';
  const orient=box.querySelector('select'),picture=box.querySelector('[data-hair-picture]'),status=box.querySelector('output');
  const axis=document.createElement('details');box.insertBefore(axis,box.querySelector('[data-hair-preview]'));
  axis.innerHTML='<summary>手动指定驱动轴</summary><label>轴根（静止 SVG 坐标 x, y）<input data-axis-root></label><label>轴梢（静止 SVG 坐标 x, y）<input data-axis-tip></label>';
  const axisFields=[axis.querySelector('[data-axis-root]'),axis.querySelector('[data-axis-tip]')];
  const materials=mountHairMaterialPanel(box,{model,connection,note,service,preview,dispatch,notify});
  let revision=-1,shown;
  function refresh(){
    const m=model(),c=connection();box.hidden=c?.type!=='strand-continuation';if(box.hidden)return;
    materials();
    if(revision===m.revision&&c===shown)return;
    if(shown?.id!==c.id){
      const prior=m.rig.curves?.find(r=>r.evidence?.continuation===c.id)?.evidence?.controlAxis;
      axisFields.forEach((el,i)=>el.value=prior?.axis[i].join(', ')??'');
    }
    revision=m.revision;shown=c;
    const traces=c.review?.visibleContours??visibleConnectionEnds(m.structure,c)??[];
    const candidates=m.structure.connections.filter(v=>v!==c&&exclusiveContinuation(v,c));
    const configured=m.rig.curves?.find(v=>v.evidence?.continuation===c.id);
    box.querySelector('[data-hair-bind]').textContent=c.nativePairScope?'确认两片为发纹并绑定':'确认并绑定两段';
    const state=c.hypothesis==='local-proposal'?'局部指定的续线':c.hypothesis==='alternative'?'其他可行配对':'推测续线';
    const witnesses=c.outlineWitnesses?.map(w=>w.source+' / 子路径 '+(w.subpath+1)).join('、');
    status.textContent=state+' · '+c.status+' · 共用端点的其他配对 '+candidates.length+(witnesses?' · 借用原有色片边界 '+witnesses:'')+(configured?' · 已绑定':'');
    if(configured)orient.value=configured.evidence.root;
    picture.replaceChildren();
    if(!c.cubic?.length)return;
    const points=[c,...candidates].flatMap(v=>v.outlinePath??v.cubic??[]),xs=points.map(p=>p[0]),ys=points.map(p=>p[1]);
    const lo=[Math.min(...xs),Math.min(...ys)],w=Math.max(...xs)-lo[0],h=Math.max(...ys)-lo[1];
    const pad=Math.max(w,h,Math.min(m.view[2],m.view[3])*.012)/2,unit=pad*.05;
    const svg=element('svg',{width:'100%',height:165,viewBox:[lo[0]-pad,lo[1]-pad,w+2*pad,h+2*pad].join(' '),'aria-label':'原图可见线段与隐藏续线候选'});
    const [x,y,width,height]=m.view;svg.append(element('image',{href:restImage(m),x,y,width,height,preserveAspectRatio:'none'}));
    for(const t of traces.filter(Boolean))svg.append(element('polyline',{points:t.points.map(p=>p.join(',')).join(' '),fill:'none',stroke:'#167565','stroke-width':unit}));
    for(const v of [...candidates,c].filter(v=>v.cubic?.length===4)){
      const d=v.outlinePath?'M'+v.outlinePath.map(p=>p.join(' ')).join(' L'):'M'+v.cubic[0].join(' ')+' C'+v.cubic.slice(1).map(p=>p.join(' ')).join(' ');
      svg.append(element('path',{d,fill:'none',
        stroke:v===c?'#024e67':'#a86526','stroke-width':unit*(v===c?1.5:1),'stroke-dasharray':[3*unit,2*unit].join(' ')}));
    }
    picture.append(svg);
  }
  function command(){
    const c=connection(),m=model();
    const bind={op:'structure.bindConnection',id:c.id,root:orient.value,parameter:parameter()};
    if(axisFields.some(el=>el.value.trim())){
      bind.axis=axisFields.map(el=>el.value.trim().split(/[,，\s]+/u).map(Number));
      bind.axisNote=note();
    }
    const confirm={op:'structure.connection',id:c.id,status:'confirmed',note:note()};
    const commands=[];
    if(c.nativePairScope)for(const id of [c.part,c.owner]){
      const p=m.structure.parts.find(part=>part.id===id);
      if(p?.status==='rejected'||p?.kind!=='unknown'&&!['strand','hair'].includes(p?.kind))
        throw Error('此绘片已有其他部件归属，请先在部件面板单独复核 '+id);
      if(p.kind==='unknown'||p.status!=='confirmed')commands.push({op:'structure.confirm',id,value:{kind:'hair'},note:note()||'局部选中这组原生描边并确认为发纹'});
    }
    if(c.status!=='confirmed'||c.review?.sourceFingerprint!==sourceFingerprint(m))commands.push(confirm);
    commands.push(bind);return {op:'batch',expectRevision:m.revision,commands};
  }
  for(const [key,action] of [['preview',()=>preview(command())],['bind',()=>dispatch(command())],
    ['withdraw',()=>dispatch({op:'structure.connection',id:connection().id,status:'candidate',note:note()})]]){
    box.querySelector('[data-hair-'+key+']').onclick=async()=>{try{await action();refresh();}catch(error){notify(error.message);}};
  }
  return refresh;
}
