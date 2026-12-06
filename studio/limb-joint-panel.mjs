import {restImage} from './structure-rest-image.mjs';
import {sourceFingerprint} from './source-identity.mjs';
import {currentJointReviews,footwearLandmarks,limbJoints} from './limb-joint-review.mjs';

const labels={shoulder:'肩',elbow:'肘',wrist:'腕',hip:'髋',knee:'膝',ankle:'踝'};
export function jointLabel(name){
  const [side,joint]=name.split('_');return (side==='left'?'人物左':'人物右')+labels[joint];
}
export function mountLimbJointPanel(host,{model,dispatch,notify}){
  host.innerHTML=`<details><summary>在原画上确认关节或取局部观察点</summary>
  <label>关节<select data-lj="name"></select></label>
  <label data-lj="windowLabel" hidden>查看原画局部<select data-lj="window"></select></label><output data-lj="evidence"></output>
  <button data-lj="zoom" aria-pressed="false">点选位置放大 2 倍</button> <button data-lj="full">返回全图</button>
  <svg data-lj="board" style="width:100%;height:220px;background:#f4f4f4;cursor:crosshair" aria-label="点选静止原图位置"><image/><g/></svg>
  <label>原画 X<input data-lj="x" type="number" step="any"></label><label>原画 Y<input data-lj="y" type="number" step="any"></label>
  <output data-lj="status"></output><label>关节判断依据<input data-lj="note"></label>
  <button data-lj="save">保存这个关节</button> <button data-lj="remove">撤下这个确认</button>
  <button data-lj="probe">加入局部观察点</button> <button data-lj="clear">清空待测点</button><output data-lj="points"></output></details>`;
  const get=k=>host.querySelector('[data-lj="'+k+'"]'),board=get('board'),image=board.querySelector('image'),dots=board.querySelector('g');
  const details=host.firstElementChild,name=get('name');
  name.replaceChildren(...limbJoints.map(n=>new Option(jointLabel(n),n)));
  let lastSource=null,points=null,manualFrame=null,chooseZoom=false;
  function zoomMode(on){
    chooseZoom=on;get('zoom').setAttribute('aria-pressed',String(on));board.style.cursor=on?'zoom-in':'crosshair';
  }
  function queries(fp=sourceFingerprint(model())){
    if(fp===lastSource&&points!==null)return points;
    const r=model().structure?.limbOwnership;
    return r?.sourceFingerprint===fp?r.local.map(p=>p.xy):[];
  }
  function pos(){
    const xy=[get('x').valueAsNumber,get('y').valueAsNumber];
    if(!xy.every(Number.isFinite))throw Error('请在静止原图中选取位置');
    return xy;
  }
  function showPoints(fp){get('points').textContent=queries(fp).map(p=>p.join(', ')).join('　');}
  function dot(p,color){
    const circle=document.createElementNS(board.namespaceURI,'circle');
    const size=Math.max(board.viewBox.baseVal.width,board.viewBox.baseVal.height);
    for(const [key,value] of Object.entries({cx:p[0],cy:p[1],r:size*.012,fill:color,stroke:'white','stroke-width':size*.002}))circle.setAttribute(key,value);
    dots.append(circle);
  }
  function frameEvidence(view,windows){
    const select=get('window'),prior=select.value;
    select.replaceChildren(new Option('查看完整原画',''),...windows.map((w,i)=>new Option(w.source+' · '+w.pixels+' 像素',String(i))));
    if(prior!==''&&windows[Number(prior)])select.value=prior;
    get('windowLabel').hidden=!windows.length;
    const chosen=select.value===''?null:windows[Number(select.value)];
    let frame=view;
    if(chosen){
      const [x,y,r,b]=chosen.bounds,pad=Math.max(r-x,b-y)/2;
      const l=Math.max(view[0],x-pad),t=Math.max(view[1],y-pad);
      frame=[l,t,Math.min(view[0]+view[2],r+pad)-l,Math.min(view[1]+view[3],b+pad)-t];
    }
    board.setAttribute('viewBox',(manualFrame??frame).join(' '));
    get('evidence').textContent=chosen?'绿色点是两次鞋面取景都支持的可见绘片 '+chosen.source+'。选好左踝或右踝后，在原稿上点击实际关节位置。':
      windows.length?'模型未定位两踝，现有 '+windows.length+' 处原画表面可放大核对。':'';
    return chosen;
  }
  function refresh(keepInputs=false){
    if(!details.open)return;
    const m=model(),fp=sourceFingerprint(m),r=m.structure?.limbOwnership;
    if(lastSource!==fp){
      const [x,y,w,h]=m.view;board.setAttribute('viewBox',m.view.join(' '));
      for(const [k,v] of Object.entries({x,y,width:w,height:h,href:restImage(m)}))image.setAttribute(k,v);
      points=null;lastSource=fp;manualFrame=null;get('window').value='';zoomMode(false);
    }
    const manual=currentJointReviews(m,fp),review=manual.find(j=>j.name===name.value);
    const automatic=r?.sourceFingerprint===fp?r.joints.find(j=>j.name===name.value):null;
    const feet=name.value.endsWith('_ankle')?footwearLandmarks(m,fp):null,foot=feet?.joints[name.value];
    const chosen=frameEvidence(m.view,feet?.paintWindows??[]);
    const original=automatic?.support==='local-confirmation'?automatic.modelXY:automatic?.xy;
    const p=review?.xy??original??foot?.xy;
    if(keepInputs!==true){get('x').value=p?.[0]??'';get('y').value=p?.[1]??'';get('note').value=review?.note??'';}
    get('remove').disabled=!review;
    const separation=feet?.separationPixels;
    get('status').textContent=['肢体模型原值 '+(original?original.join(', '):'未定位'),
      foot?'鞋面复核的原始踝点 '+foot.xy.map(v=>v.toFixed(2)).join(', '):'',
      Number.isFinite(separation)&&separation<=1?'两个模型踝点相距不足或等于一个取景像素，请对照左右脚':'',
      '本图已确认 '+manual.length+' 个关节'].filter(Boolean).join(' · ');
    const pending=keepInputs===true?[get('x').valueAsNumber,get('y').valueAsNumber]:null;
    dots.replaceChildren();if(chosen)dot(chosen.point,'#17624a');if(foot)dot(foot.xy,'#7557a1');if(original)dot(original,'#466eae');
    if(pending?.every(Number.isFinite))dot(pending,'#a23930');else if(review)dot(review.xy,'#a23930');showPoints(fp);
  }
  board.addEventListener('click',e=>{
    const p=new DOMPoint(e.clientX,e.clientY).matrixTransform(board.getScreenCTM().inverse()),[x,y,w,h]=model().view;
    if(p.x<x||p.x>x+w||p.y<y||p.y>y+h)return;
    if(chooseZoom){
      const v=board.viewBox.baseVal,width=v.width/2,height=v.height/2;
      manualFrame=[Math.max(x,Math.min(x+w-width,p.x-width/2)),Math.max(y,Math.min(y+h-height,p.y-height/2)),width,height];
      zoomMode(false);refresh(true);return;
    }
    get('x').value=p.x.toFixed(4);get('y').value=p.y.toFixed(4);dots.replaceChildren();dot([p.x,p.y],'#a23930');
  });
  const run=fn=>async()=>{try{await fn();}catch(e){notify(e.message);}};
  get('save').onclick=run(()=>dispatch({op:'structure.limbJoint',name:name.value,xy:pos(),note:get('note').value}));
  get('remove').onclick=run(()=>dispatch({op:'structure.limbJoint',name:name.value,xy:null}));
  get('probe').onclick=run(()=>{const xy=pos(),old=queries();if(old.length>=64)throw Error('一次最多测量 64 个局部位置');
    points=old.some(p=>p[0]===xy[0]&&p[1]===xy[1])?old:[...old,xy];showPoints();});
  get('zoom').onclick=()=>zoomMode(!chooseZoom);
  get('full').onclick=()=>{get('window').value='';manualFrame=null;zoomMode(false);refresh(true);};
  get('clear').onclick=()=>{points=[];showPoints();};
  get('window').onchange=()=>{manualFrame=null;zoomMode(false);refresh(true);};
  name.onchange=()=>{get('window').value='';manualFrame=null;zoomMode(false);refresh();};details.ontoggle=()=>refresh();
  return {refresh,queries};
}
