import {pathSegments,serializeSegments} from './path-data.mjs';
import {segmentPoint} from './path-topology.mjs';
import {openEndpoints} from './path-subpaths.mjs';
import {topologyRebinds} from './vector-topology-binding.mjs';
import {element} from './svg-dom.mjs';
import {layoutGeometry} from './vector-layout-geometry.mjs';
import {mountPathHandles} from './vector-path-handles.mjs';
import {mountOutlinePanel} from './outline-panel.mjs';

function fragment(s){
  const move={type:'M',command:'M',end:s.from};
  return serializeSegments([move,s.type==='Z'?{type:'L',command:'L',end:s.end}:s],true);
}
function nearestParameter(s,p){
  const distance=t=>{const [x,y]=segmentPoint(s,t);return (p.x-x)**2+(p.y-y)**2;};
  const divisions=32;let sample=0;
  for(let i=1;i<=divisions;i++)if(distance(i/divisions)<distance(sample/divisions))sample=i;
  let lo=Math.max(0,(sample-1)/divisions),hi=Math.min(1,(sample+1)/divisions);
  for(let n=0;n<18;n++){
    const a=(2*lo+hi)/3,b=(lo+2*hi)/3;
    if(distance(a)<=distance(b))hi=b;else lo=a;
  }
  return Math.max(.001,Math.min(.999,Math.round((lo+hi)*500)/1000));
}

export function mountTopologyPanel(ctx){
  const {host,model,index,selected,select,dispatch,notify}=ctx;
  const panel=document.createElement('details');host.append(panel);
  panel.innerHTML='<summary>路径节点与分段</summary><output data-id></output><div data-view></div><label>所选路径段<select data-segment></select></label><label>分割位置<input data-t type="range" min=".001" max=".999" step=".001" value=".5"><output data-pos></output></label><button data-act="split">在标记处分割</button><button data-act="deleteNode">删除所选端点</button><button data-act="open">打开此子路径</button><button data-act="close">闭合此子路径</button><label><input data-rebind type="checkbox">同时重绑引用该路径旧节点的眼睑与发束</label>';
  panel.insertAdjacentHTML('beforeend','<button data-act="break">从所选节点断开</button><label>接合的另一端<select data-other></select></label><small>点击第一个端点，再按住 Shift 点击另一端。端点相离时添加直线。</small><button data-act="join">接合两个端点</button>');
  panel.querySelector('[data-view]').insertAdjacentHTML('beforebegin','<label>静止路径缩放<input aria-label="静止路径缩放" type="range" min="1" max="5" step=".25" value="1" data-zoom></label>');
  panel.insertAdjacentHTML('beforeend','<div data-arc><label>椭圆水平半径<input data-rx type="number" min="0" step="any"></label><label>椭圆垂直半径<input data-ry type="number" min="0" step="any"></label><label>椭圆轴角度<input data-rotation type="number" step="any"></label><label><input data-large type="checkbox">选择大弧</label><label><input data-sweep type="checkbox">顺向弧</label><button data-applyarc>应用椭圆参数</button></div>');
  const q=k=>panel.querySelector('[data-'+k+']'),picker=q('segment'),slider=q('t'),other=q('other');
  picker.setAttribute('aria-label','所选路径段');
  const view=element('svg',{'aria-label':'路径分段画布'});
  view.style.cssText='width:100%;height:185px;background:#f6f7f7;touch-action:none;display:block';
  const curves=element('g'),nodes=element('g'),marker=element('circle',{fill:'#da642d',stroke:'white','stroke-width':1.5,'vector-effect':'non-scaling-stroke','pointer-events':'none'});
  const located=element('circle',{fill:'none',stroke:'#a24728','stroke-width':2,'vector-effect':'non-scaling-stroke','pointer-events':'none','data-current-source-point':'',display:'none'});
  view.append(curves,nodes,marker,located);q('view').append(view);
  let lastId,lastD,segments=[],ends=[],current=0,box,focus,size=1,rootMatrix,revision=-1;
  function frame(){
    if(!box)return;
    const zoom=q('zoom').valueAsNumber,w=box[2]/zoom,h=box[3]/zoom;
    const c=zoom===1||!focus?[box[0]+box[2]/2,box[1]+box[3]/2]:focus;
    view.setAttribute('viewBox',[c[0]-w/2,c[1]-h/2,w,h].join(' '));
  }
  async function commit(edit,expected=model().revision){
    const rebinds=q('rebind').checked?topologyRebinds(model(),index(),lastId):[];
    await dispatch(rebinds.length?{op:'batch',commands:[edit,...rebinds],expectRevision:expected}:{...edit,expectRevision:expected});
    refresh();
  }
  const outline=mountOutlinePanel(ctx,picker.parentElement);
  const handles=mountPathHandles({view,nodes,panel,choose:i=>{current=i;update();},commit,select,notify,outline,
    source:()=>({id:selected(),d:index().get(selected())?.[1].d,revision:model().revision,matrix:rootMatrix})});
  function update(){
    located.setAttribute('display','none');
    picker.value=String(current);q('pos').value=Number(slider.value).toFixed(3);
    const seg=segments[current];
    for(const line of curves.children)line.firstChild.setAttribute('stroke',+line.dataset.index===current?'#075c99':'#707477');
    const radius=size*.016/q('zoom').valueAsNumber;
    for(const node of nodes.children){
      node.setAttribute('fill',+node.dataset.node===current?'#075c99':node.dataset.node===other.value?'#da642d':'white');
      node.setAttribute('r',radius);
    }
    handles.render(seg,current,radius);marker.setAttribute('r',radius*1.2);
    for(const b of panel.querySelectorAll('button[data-act]'))b.disabled=!seg;
    q('arc').hidden=seg?.type!=='A';
    if(seg?.arc){
      for(const [i,name] of ['rx','ry','rotation'].entries())q(name).value=seg.arc[i];
      q('large').checked=Boolean(seg.arc[3]);q('sweep').checked=Boolean(seg.arc[4]);
    }
    panel.querySelector('[data-act=join]').disabled=!ends.some(e=>e.segment===current)||other.value===''||Number(other.value)===current;
    if(!seg){marker.style.display='none';return;}
    const [x,y]=segmentPoint(seg,Number(slider.value));marker.setAttribute('cx',x);marker.setAttribute('cy',y);marker.style.display='';
  }
  function refresh(){
    outline.refresh();
    if(!panel.open)return;
    const id=selected(),record=index().get(id),d=record?.[0]==='path'?record[1].d??'':null;
    if(lastId===id&&lastD===d&&revision===model().revision)return;
    revision=model().revision;rootMatrix=d?layoutGeometry(model(),index(),{ids:[id],measure:false}).entries.get(id)?.matrix:null;
    if(lastId===id&&lastD===d)return;
    const same=lastId===id;lastId=id;lastD=d;segments=d?pathSegments(d):[];
    if(!same){current=segments.findIndex(s=>s.type!=='M');q('rebind').checked=false;q('zoom').value='1';focus=null;}
    current=Math.max(0,Math.min(current,segments.length-1));
    q('id').textContent=d===null?'请先在原画或对象列表选择路径':id;
    picker.replaceChildren(...segments.map((s,i)=>new Option(i+' · '+s.command,String(i))));
    const oldOther=other.value;ends=openEndpoints(segments);
    other.replaceChildren(...ends.map(e=>new Option(e.segment+' · 子路径 '+(e.part+1)+(e.side==='start'?' 起点':' 终点'),String(e.segment))));
    other.value=ends.some(e=>String(e.segment)===oldOther)?oldOther:String(ends.find(e=>e.segment!==current)?.segment??'');
    curves.replaceChildren();nodes.replaceChildren();
    if(!segments.length){update();return;}
    for(const [i,s] of segments.entries()){
      if(s.type==='M')continue;
      const group=element('g',{'data-index':i}),attrs={d:fragment(s),fill:'none','vector-effect':'non-scaling-stroke'};
      group.append(element('path',{...attrs,'stroke-width':2}),element('path',{...attrs,stroke:'transparent','stroke-width':14,'pointer-events':'stroke'}));curves.append(group);
    }
    const b=curves.getBBox();let x=b.x,y=b.y,r=x+b.width,bottom=y+b.height;
    for(const s of segments)for(const p of [s.end,s.c1,s.c2,s.q])if(p){x=Math.min(x,p[0]);y=Math.min(y,p[1]);r=Math.max(r,p[0]);bottom=Math.max(bottom,p[1]);}
    size=Math.max(r-x,bottom-y,1);const pad=size*.1;box=[x-pad,y-pad,Math.max(r-x,1)+2*pad,Math.max(bottom-y,1)+2*pad];frame();
    for(const [i,s] of segments.entries())if(s.type!=='Z'||ends.some(e=>e.segment===i))nodes.append(element('circle',{cx:s.end[0],cy:s.end[1],r:size*.016,
      fill:'white',stroke:'#333','stroke-width':1,'vector-effect':'non-scaling-stroke','data-node':i}));
    update();
  }
  view.onclick=e=>{
    const pick=e.target.closest('[data-index],[data-node]');if(!pick)return;
    if(e.shiftKey&&pick.dataset.node!==undefined&&ends.some(v=>v.segment===+pick.dataset.node)){
      other.value=pick.dataset.node;update();return;
    }
    if(pick.dataset.node!==undefined)current=+pick.dataset.node;
    else {current=+pick.dataset.index;const local=new DOMPoint(e.clientX,e.clientY).matrixTransform(view.getScreenCTM().inverse());
      slider.value=nearestParameter(segments[current],local);}
    update();
  };
  picker.onchange=()=>{current=+picker.value;update();};slider.oninput=other.onchange=update;
  q('zoom').oninput=()=>{if(segments[current])focus=segmentPoint(segments[current],.5);frame();update();};
  q('applyarc').onclick=async()=>{try{
    const edit={op:'arc',id:lastId,segment:current,large:Number(q('large').checked),sweep:Number(q('sweep').checked)};
    for(const k of ['rx','ry','rotation'])edit[k]=q(k).valueAsNumber;await commit(edit);
  }catch(e){notify(e.message);}};
  for(const b of panel.querySelectorAll('button[data-act]'))b.onclick=async()=>{
    try{
      const edit={op:'path.'+b.dataset.act,id:lastId,segment:current};
      if(b.dataset.act==='split')edit.t=Number(slider.value);
      if(b.dataset.act==='join')edit.otherSegment=Number(other.value);
      await commit(edit);
    }catch(e){notify(e.message);}
  };
  refresh.locate=p=>{
    panel.open=true;refresh();if(!segments[p.segment])return;
    current=p.segment;focus=[p.x,p.y];frame();update();
    located.setAttribute('cx',p.x);located.setAttribute('cy',p.y);located.setAttribute('r',size*.035/q('zoom').valueAsNumber);
    located.removeAttribute('display');handles.coords(focus,p.role);
    panel.scrollIntoView({block:'nearest'});
  };
  panel.ontoggle=refresh;return refresh;
}
