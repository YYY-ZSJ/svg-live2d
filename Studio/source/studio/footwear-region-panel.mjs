import {element} from './svg-dom.mjs';
import {restImage} from './structure-rest-image.mjs';
import {footDrawingScopes} from './footwear-region-binding.mjs';

const labels={left:'角色左脚',right:'角色右脚'};
const reasons={'two-ankles-required':'缺少一侧可靠踝点','need-two-separate-visible-islands':'原件上缺少两片独立的可见鞋面',
  'side-vote-not-unique-per-island':'两次取景的左右判定无法唯一对应两个区域','side-and-ankle-disagree':'侧别与踝点位置冲突',
  'shoe-context-exceeds-ankle-radius':'鞋区可能连到邻近衣料','overlapping-foot-transitions':'两侧过渡带相交'};

function showRegions(stage,model,regions,roots){
  const [x,y,width,height]=model.view,art=element('image',{x,y,width,height,href:restImage(model),preserveAspectRatio:'none'});
  const lo=[0,1].map(i=>Math.min(...regions.map(r=>Math.min(r.root[i],r.box[i])-r.margin)));
  const hi=[0,1].map(i=>Math.max(...regions.map(r=>Math.max(r.root[i],r.box[i+2])+r.margin)));
  stage.setAttribute('viewBox',[...lo,hi[0]-lo[0],hi[1]-lo[1]].join(' '));stage.replaceChildren(art);
  for(const {side,box:[x,y,r,b],root,tip:[x2,y2]} of regions){
    const [cx,cy]=roots[side]??root;
    const stroke=side==='left'?'#b32c21':'#1564ae',frame={'vector-effect':'non-scaling-stroke',stroke};
    stage.append(element('rect',{...frame,x,y,width:r-x,height:b-y,fill:'none','stroke-dasharray':side==='left'?'none':'4 2'}),
      element('line',{...frame,x1:cx,y1:cy,x2,y2,'stroke-width':2}),
      element('circle',{...frame,cx,cy,r:Math.max(hi[0]-lo[0],hi[1]-lo[1])*.012,fill:'white'}));
  }
}

export function mountFootRegions(host,{model,part,preview,dispatch,notify}){
  const panel=document.createElement('details');
  panel.innerHTML='<summary>双脚局部候选与蒙皮</summary><output data-pair="result"></output><label>参与运动的源件<select data-pair="target"></select></label><label>复核意见<input data-pair="note" placeholder="核对鞋区、踝点和所选叠绘范围"></label><button data-pair="preview">预览双侧绑定</button><button data-pair="apply">确认并应用双侧绑定</button>';
  host.append(panel);
  const q=k=>panel.querySelector('[data-pair="'+k+'"]'),stage=element('svg',{width:'100%',height:155,'aria-label':'原画上的双鞋范围与踝点'});
  q('result').after(stage);
  const sides=Object.keys(labels),select=document.createElement('select'),inputs={};
  select.append(new Option('查看踝点',''),...sides.map(side=>new Option('在图上点选'+labels[side]+'踝点',side)));
  select.setAttribute('aria-label','点选修正的踝点');stage.after(select);
  for(const side of sides){
    const field=document.createElement('label'),input=document.createElement('input');
    input.dataset.ankle=side;field.append(labels[side]+'踝点（SVG x y）',input);select.before(field);inputs[side]=input;
    input.onchange=()=>{try{draw();}catch(e){notify(e.message);}};
  }
  function readRoots(){
    const roots={};
    for(const [side,input] of Object.entries(inputs)){
      if(!input.value.trim())continue;
      const xy=input.value.trim().split(/[\s,]+/).map(Number);
      if(xy.length!==2||!xy.every(Number.isFinite))throw Error(labels[side]+'踝点需要两个有限坐标，留空可使用预测值');
      roots[side]=xy;
    }
    return roots;
  }
  function draw(){showRegions(stage,model(),part().footwearReview.bilateral.regions,readRoots());}
  stage.onclick=e=>{
    if(!select.value)return;
    const p=new DOMPoint(e.clientX,e.clientY).matrixTransform(stage.getScreenCTM().inverse());
    inputs[select.value].value=[p.x,p.y].map(v=>Number(v.toFixed(6))).join(' ');
    try{draw();}catch(err){notify(err.message);}
  };
  let previousId,source,observed;
  function refresh(){
    const m=model(),p=part(),record=p?.footwearReview?.bilateral,ready=record?.status==='candidate'&&p.status!=='rejected'&&p.kind==='accessory';
    panel.hidden=!record;
    if(!record||!panel.open)return;
    stage.style.display=ready?'':'none';select.hidden=!ready;panel.querySelectorAll('label,button').forEach(el=>el.hidden=!ready);
    q('result').textContent=ready?record.regions.map(r=>labels[r.side]+' · '+(r.side==='left'?'红色实线':'蓝色虚线')+' · '+r.sourcePixels+' 个可见源像素，双视图一致 '+Math.round(r.viewAgreement*100)+'%').join('。 ')
      :reasons[record.reason]??'当前部件的归属需要重新复核';
    if(!ready)return;
    if(p.id!==previousId||record.sourceFingerprint!==source){
      q('note').value='';select.value='';previousId=p.id;source=record.sourceFingerprint;observed=undefined;
      for(const r of record.regions){inputs[r.side].value='';inputs[r.side].placeholder=r.root.join(' ');}
    }
    if(observed===m.revision)return;
    const prior=q('target').value,scopes=footDrawingScopes(m,p);
    q('target').replaceChildren(...scopes.map((scope,i)=>new Option(i?'手工核对叠绘组 '+scope:'原可见绘片 '+scope,scope)));
    if(scopes.includes(prior))q('target').value=prior;
    try{draw();}catch(e){notify(e.message);}observed=m.revision;
  }
  for(const [name,action] of [['preview',preview],['apply',dispatch]])q(name).onclick=async()=>{
    try{await action({op:'structure.bindFootRegions',id:part().id,target:q('target').value,roots:readRoots(),note:q('note').value});refresh();}
    catch(e){notify(e.message);}
  };
  panel.ontoggle=refresh;
  return refresh;
}
