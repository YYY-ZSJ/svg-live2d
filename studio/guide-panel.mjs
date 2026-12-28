import {isHandle} from './guide-cubic.mjs';
import {guideFromPath,loopGuide} from './guide-edit.mjs';
import {setInfluence} from './skin-weights.mjs';
import {automaticWeights} from './skeleton.mjs';
import {mountGuideOverlay} from './guide-overlay.mjs';

export function mountGuidePanel(panel,env,path,ordered){
  const {model,index,notify}=env,box=document.createElement('fieldset');panel.append(box);
  box.className='rig-controls';
  box.innerHTML=`<legend>独立加权导向</legend>
    <button data-copy>复制源线为三次导向</button><button data-new>新建一段曲线</button>
    <button data-loop>新建闭环</button>
    <button data-unlink>改用原 SVG 路径</button>
    <section>
      <label>导向形状<select data-curve><option value="cubic">三次贝塞尔</option><option value="polyline">折线</option></select></label>
      <label>沿线速度<select data-sampling><option value="arc">当前弧长等速</option><option value="setup">静止分段与曲线参数</option><option value="sampled">固定分段兼容</option></select></label>
      <label><input type="checkbox" data-close>闭合导向</label>
      <label>导向控制点<select data-point aria-label="导向控制点"></select></label>
      <div class="coord"><label>静止 X<input data-x type="number" step="any"></label><label>静止 Y<input data-y type="number" step="any"></label></div>
      <label>引导骨<select data-driver aria-label="引导骨"></select></label><label>当前点的权重<input data-weight type="number" min="0" max="1" step=".05"></label>
      <button data-auto>按未跟随的骨骼自动配权</button><button data-set>调整此点权重</button><button data-clear>解除全部配权</button>
      <output></output>
      <small>静止坐标和权重在保存路径约束后生效。先保存，再在舞台拖点打键。</small>
    </section>`;
  const el=s=>box.querySelector('[data-'+s+']'),section=box.querySelector('section'),output=box.querySelector('output');
  const point=el('point'),driver=el('driver'),weight=el('weight');
  const overlay=mountGuideOverlay(panel,env,i=>{point.value=String(i);show();});
  let guide;
  function show(){
    if(!guide)return;
    const i=Number(point.value),[x,y]=guide.vertices[i]??[0,0],row=guide.weights?.[i];
    el('x').value=+x.toFixed(6);el('y').value=+y.toFixed(6);weight.value=+(row?.[driver.value]??0).toFixed(6);
    output.textContent=row?Object.entries(row).map(([id,w])=>id+' '+(100*w).toFixed(1)+'%').join(' · '):'静止 SVG 坐标，未配权';
  }
  function populate(){
    const previous=point.value;
    const kind=i=>isHandle(guide,i)?'手柄':'锚点';
    el('sampling').disabled=guide.curve!=='cubic';
    point.replaceChildren(...guide.vertices.map((_,i)=>new Option(i+' · '+kind(i),String(i))));
    if(previous&&guide.vertices[Number(previous)])point.value=previous;
    show();
  }
  function draft(value){
    guide=structuredClone(value);
    section.hidden=!guide;path.disabled=!!guide;el('unlink').hidden=!guide;
    if(!guide)return;
    el('curve').value=guide.curve??'polyline';el('close').checked=!!guide.closed;
    el('sampling').value=guide.sampling??'arc';el('curve').disabled=!!guide.endHandles;
    const prior=driver.value;
    driver.replaceChildren(...(model().rig.bones??[]).map(b=>new Option(b.id,b.id)));
    if([...driver.options].some(o=>o.value===prior))driver.value=prior;
    populate();
  }
  const action=(name,fn)=>el(name).onclick=()=>{try{fn();}catch(e){notify(e.message);}};
  action('copy',()=>draft(guideFromPath(model(),index().get(path.value))));
  action('new',()=>{
    const [x,y,w,h]=model().view;
    draft({curve:'cubic',vertices:[[.15,.5],[.35,.12],[.65,.88],[.85,.5]].map(([u,v])=>[x+u*w,y+v*h])});
  });
  action('loop',()=>draft(loopGuide(model().view)));
  action('unlink',()=>draft(null));
  action('clear',()=>{delete guide.weights;delete guide.bindOffsets;show();});
  action('auto',()=>{
    const bones=model().rig.bones??[],excluded=new Set(JSON.parse(ordered.value));
    const parents=new Map(bones.map(b=>[b.id,b.parent]));
    const eligible=bones.filter(b=>{
      for(let id=b.id;id;id=parents.get(id))if(excluded.has(id))return false;
      return true;
    });
    guide.weights=automaticWeights(bones,guide.vertices,{bones:eligible.map(b=>b.id)});
    delete guide.bindOffsets;show();
  });
  action('set',()=>{
    if(!guide.weights)throw Error('请先自动配权');
    const i=Number(point.value);
    guide.weights[i]=setInfluence(guide.weights[i],driver.value,weight.valueAsNumber);
    show();
  });
  el('sampling').onchange=()=>{guide.sampling=el('sampling').value;};
  el('curve').onchange=()=>{
    guide.curve=el('curve').value;
    if(guide.curve==='polyline'){delete guide.sampling;el('sampling').value='arc';}
    populate();
  };
  el('close').onchange=()=>{guide.closed=el('close').checked;};
  for(const [i,key] of ['x','y'].entries())el(key).onchange=()=>{guide.vertices[Number(point.value)][i]=el(key).valueAsNumber;};
  point.onchange=driver.onchange=show;
  return {read:()=>guide,draw:overlay.draw,load(c){draft(c?.guide);overlay.select(c);}};
}
