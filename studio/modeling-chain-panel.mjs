import {restBoneFrames} from './skeleton.mjs';
import {element,importDrawing} from './svg-dom.mjs';
import {alignBoneOverlay,boneStrokes,scenePoint,sceneScale} from './modeling-chain-view.mjs';

export function mountChainCreator(host,{model,dispatch,notify,onSaved}) {
  const panel=document.createElement('details');
  panel.dataset.modelTool='skeleton';panel.dataset.keywords='建骨 骨链';
  panel.innerHTML='<summary>在静止原稿上建立骨链</summary><label>骨链名称<input value="chain"></label><label>骨链运动父骨<select></select></label><div data-chain-view aria-label="静止骨链画布"></div><output aria-label="待创建骨点"></output><button data-remove>撤回一个骨点</button><button data-build>创建所画骨链</button>';
  host.append(panel);
  const name=panel.querySelector('input'),parent=panel.querySelector('select'),view=panel.querySelector('[data-chain-view]');
  const status=panel.querySelector('output'),remove=panel.querySelector('[data-remove]'),build=panel.querySelector('[data-build]');
  view.style.cssText='position:relative;height:210px;background:white;touch-action:none';
  const art=document.createElement('div');art.style.cssText='position:absolute;inset:0;pointer-events:none';view.append(art);
  const shadow=art.attachShadow({mode:'open'}),canvas=element('svg',{'aria-label':'原稿骨点','role':'img'});view.append(canvas);
  canvas.style.cssText='position:absolute;inset:0;width:100%;height:100%;cursor:crosshair';
  const drawing=element('g'),group=element('g'),draft=element('g');drawing.append(group,draft);canvas.append(drawing);
  const stroke=boneStrokes(group);
  let lastModel=null,artRoot=null,revision=-1,points=[],baseRevision;
  function paint() {
    draft.replaceChildren();if(!artRoot)return;
    alignBoneOverlay(canvas,drawing,artRoot);const r=4*sceneScale(artRoot);
    if(points.length)draft.append(element('polyline',{points:points.map(p=>p.join(',')).join(' '),fill:'none',stroke:'#d15923','stroke-width':2,'vector-effect':'non-scaling-stroke'}));
    for(const [x,y] of points)draft.append(element('circle',{cx:x,cy:y,r,fill:'#d15923'}));
    status.textContent=points.length?'已放置 '+points.length+' 个骨点':'依次点选骨根、关节和末端';
    build.disabled=points.length<2;remove.disabled=!points.length;
  }
  function refresh(kind){
    panel.hidden=kind!=='skeleton';
    if(panel.hidden||!panel.open||!host.open)return;
    const m=model(),bones=m.rig.bones??[];
    if(lastModel!==m||revision!==m.revision){
      if(points.length&&(lastModel!==m||baseRevision!==m.revision)){points=[];notify('工程已更新，请在最新静止原稿上重新放置骨点');}
      lastModel=m;revision=m.revision;artRoot=importDrawing(shadow,m.source.svg,m.view,m.resources);
      canvas.setAttribute('viewBox',m.view.join(' '));
      const old=parent.value;parent.replaceChildren(new Option('SVG 根坐标',''),...bones.map(b=>new Option(b.id,b.id)));
      if(bones.some(b=>b.id===old))parent.value=old;
    }
    const {world}=restBoneFrames(bones);stroke(bones,id=>world.get(id),[parent.value]);paint();
  }
  parent.onchange=()=>refresh('skeleton');
  canvas.addEventListener('pointerdown',e=>{
    if(e.button!==0)return;
    e.preventDefault();if(!points.length)baseRevision=model().revision;
    points.push(scenePoint(artRoot,e));paint();
  });
  remove.onclick=()=>{points.pop();paint();};
  build.onclick=async()=>{
    const placed=points;
    try{
      const base=name.value.trim();if(!base)throw Error('请填写骨链名称');
      const ids=placed.slice(1).map((_,i)=>base+'-'+(i+1));
      points=[];await dispatch({op:'skeleton.chain',ids,points:placed,parent:parent.value||null,expectRevision:baseRevision});
      onSaved(ids[0]);paint();
    }catch(e){if(baseRevision===model().revision)points=placed;paint();notify(e.message);}
  };
  panel.ontoggle=()=>{if(panel.open&&!panel.hidden)refresh('skeleton');};
  new ResizeObserver(()=>{if(artRoot&&panel.open&&!panel.hidden&&host.open)paint();}).observe(view);
  return refresh;
}
