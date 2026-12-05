import {element} from './svg-dom.mjs';
import {restImage} from './structure-rest-image.mjs';

export function addInkPanel(panel,{model,selected,service,preview,dispatch,notify}){
  const box=document.createElement('details');
  box.innerHTML='<summary>让原画线稿随填色运动</summary><label>已绑定的填色路径<input data-ink-owner></label><button data-ink-current>使用画布选中对象</button><p>可在原画上依次点击圈选局部。留空时测量整条填色边界。</p><div data-ink-board></div><button data-ink-clear>清除圈选</button><button data-ink-measure>测量邻近笔触</button><label>导入已有测量<input type="file" accept=".json" data-ink-file></label><div data-ink-rows></div><label>确认依据<input data-ink-note></label><button data-ink-preview>预览笔触随动</button><button data-ink-apply>应用所选笔触</button>';
  panel.append(box);
  const q=k=>box.querySelector('[data-ink-'+k+']'),board=element('svg',{height:230,width:'100%','aria-label':'线稿局部圈选'});
  const saved=document.createElement('select'),drop=document.createElement('button');
  saved.setAttribute('aria-label','已连接的原画笔触');drop.textContent='解除所选线稿连接';box.append(saved,drop);
  const extent=document.createElement('label'),full=document.createElement('input');full.type='checkbox';full.dataset.inkFull='';
  extent.append(full,'采用圈内整段笔触（含超出填色边缘的末梢）');q('measure').before(extent);
  const art=element('image',{preserveAspectRatio:'none'}),poly=element('polygon',{fill:'#008098','fill-opacity':.13,stroke:'#008098','vector-effect':'non-scaling-stroke'});
  board.append(art,poly);board.style.cursor='crosshair';q('board').append(board);
  let points=[],evidence=null;
  function reset(){evidence=null;q('rows').replaceChildren();}
  function draw(){poly.setAttribute('points',points.map(p=>p.join(',')).join(' '));}
  function refresh(){
    if(!box.open)return;
    const m=model(),[x,y,width,height]=m.view;
    const last=saved.value;saved.replaceChildren(...(m.rig.inkBindings??[]).map(r=>new Option(r.target+' → '+r.owner,r.id)));
    if([...saved.options].some(o=>o.value===last))saved.value=last;
    drop.disabled=!saved.value;
    for(const [k,v] of Object.entries({x,y,width,height}))art.setAttribute(k,v);
    art.setAttribute('href',restImage(m));
    const b=m.structure?.parts?.find(p=>p.targets.includes(q('owner').value))?.bounds;
    const pad=b?Math.max(b[2]-b[0],b[3]-b[1])*.15:0;
    board.setAttribute('viewBox',b&&pad>0?[b[0]-pad,b[1]-pad,b[2]-b[0]+2*pad,b[3]-b[1]+2*pad].join(' '):m.view.join(' '));
  }
  function setOwner(value){q('owner').value=value;points=[];draw();reset();refresh();}
  function load(data){
    if(data?.basis!=='rest-svg-edge-and-native-removal'||!Array.isArray(data.candidates))throw Error('需要源笔触贡献测量 JSON');
    setOwner(data.owner);points=data.polygon??[];full.checked=Boolean(data.useDrawnRegion);draw();evidence=data;
    for(const c of data.candidates){
      const label=document.createElement('label'),choose=document.createElement('input');choose.type='checkbox';choose.name=c.target;
      choose.disabled=c.decision==='withheld';choose.dataset.mode=c.decision==='local-review'?'local':'whole';
      label.append(choose,c.target+' · '+({withheld:'拒绝绑定','whole-candidate':'整条候选','local-review':'仅局部可选','surface-review':'同色重叠画层，需确认整件归属'})[c.decision]+' · 边缘贡献 '+(c.visibleEdgePixels??0)+' px');q('rows').append(label);
    }
  }
  function execute(k,fn){q(k).onclick=async()=>{try{await fn();}catch(e){notify(e.message);}};}
  box.ontoggle=refresh;q('owner').onchange=()=>setOwner(q('owner').value.trim());
  full.onchange=reset;
  execute('current',()=>setOwner(selected()??''));execute('clear',()=>{points=[];draw();reset();});
  board.onclick=e=>{
    const p=new DOMPoint(e.clientX,e.clientY).matrixTransform(board.getScreenCTM().inverse());
    const [x,y,w,h]=model().view;if(p.x<x||p.y<y||p.x>x+w||p.y>y+h||points.length>=256)return;
    points.push([p.x,p.y]);draw();reset();
  };
  q('measure').hidden=document.body.dataset.live!=='true';
  execute('measure',async()=>{
    if(points.length&&points.length<3)throw Error('局部圈选至少需要三个点');
    if(full.checked&&!points.length)throw Error('采用圈内整段时需要先圈选局部');
    const owner=q('owner').value.trim();if(!owner)throw Error('请指定已绑定的主体源路径');
    q('measure').disabled=true;
    try{load(await service({op:'structure.inkMeasure',owner,...(points.length?{polygon:points,useDrawnRegion:full.checked}:{})}));}
    finally{q('measure').disabled=false;}
  });
  q('file').onchange=async()=>{try{if(q('file').files[0])load(JSON.parse(await q('file').files[0].text()));}catch(e){notify(e.message);}finally{q('file').value='';}};
  const command=()=>({op:'structure.bindInk',evidence,note:q('note').value,
    selections:[...q('rows').querySelectorAll('input:checked')].map(c=>({target:c.name,mode:c.dataset.mode}))});
  execute('preview',()=>preview(command()));execute('apply',async()=>{await dispatch(command());refresh();});
  drop.onclick=async()=>{try{await dispatch({op:'structure.unbindInk',id:saved.value});refresh();}catch(e){notify(e.message);}};
}
