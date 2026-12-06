import {inverseSurfaceMap,materialPoint,posedSurfacePoint} from './exposure-mesh.mjs';
import {pointsOf} from './path-data.mjs';

const project=(matrix,[x,y])=>{
  const p=new DOMPoint(x,y).matrixTransform(matrix);
  if(!Number.isFinite(p.x)||!Number.isFinite(p.y))throw Error('当前坐标系退化');
  return [p.x,p.y];
};

// A runtime mesh maps source material into root SVG space; affine ancestors already enter that map.
function pointSpace(svg,id,observation) {
  const node=svg.getElementById(id);
  if(!node||node.closest('defs,symbol,pattern,marker,mask,clipPath'))throw Error('此源对象需要选择绘制实例');
  const meshes=observation.modeling.meshes;
  let surface;
  for(let el=node;el&&el!==svg;el=el.parentElement){
    if(!meshes[el.id]||meshes[el.id].affine)continue;
    if(surface)throw Error('多层非线性表面需要在原稿中定位');
    surface=el;
  }
  if(!surface){
    const matrix=node.getScreenCTM();
    if(!matrix)throw Error('当前对象没有绘制坐标');
    return {screen:p=>project(matrix,p),inverse:()=>p=>project(matrix.inverse(),p)};
  }
  const map=meshes[surface.id].surfaceMap,screen=svg.getScreenCTM();
  const local=surface.getScreenCTM().inverse().multiply(node.getScreenCTM());
  return {
    screen:p=>project(screen,posedSurfacePoint(map,project(local,p))),
    inverse(){
      let cells;
      try{cells=inverseSurfaceMap(map,observation.modeling.folded[surface.id]);}
      catch{throw Error('此姿态的网格折叠、重叠或退化，无法唯一定位源点');}
      const source=local.inverse(),root=screen.inverse();
      return p=>{
        let material;
        try{material=materialPoint(cells,project(root,p));}
        catch{throw Error('拖动位置超出当前材料网格');}
        return project(source,material);
      };
    }
  };
}

// The pointer is compared to projected authored endpoints, including paths with relative SVG commands.
export function nearestPosedEndpoint(svg,id,d,frame,client) {
  let space;
  try{space=pointSpace(svg,id,frame);}catch{return 0;}
  let best=Infinity,index=0;
  pointsOf(d).forEach((p,i)=>{
    if(p.role!=='end')return;
    let screen;
    try{screen=space.screen([p.x,p.y]);}catch{return;} // The cage may cover only part of the path.
    const distance=Math.hypot(screen[0]-client[0],screen[1]-client[1]);
    if(distance<best){index=i;best=distance;}
  });
  return index;
}

export function mountPosedPathHandle({handle,button,fields,commit,select,notify}) {
  const hint=document.createElement('output');
  hint.hidden=true;hint.setAttribute('aria-live','polite');button.parentElement.after(hint);
  handle.setAttribute('vector-effect','non-scaling-stroke');
  button.title='暂停后点击角色路径可选最近的端点，再拖动控制点修改原稿';
  const sourceTip=reason=>{hint.hidden=false;hint.textContent=reason+'。可在「路径节点与分段」编辑原稿。';};
  let state,drag,space,displayed;
  function show(screen){
    const overlay=handle.ownerSVGElement.getScreenCTM(),p=project(overlay.inverse(),screen);
    handle.setAttribute('r',5/Math.hypot(overlay.a,overlay.b));
    handle.setAttribute('cx',p[0]);handle.setAttribute('cy',p[1]);handle.style.display='block';
  }
  function refresh(next){
    state=next;space=null;hint.hidden=true;handle.style.display='none';
    if(!next)return;
    try{
      space=pointSpace(next.svg,next.id,next.frame);
      displayed=space.screen([next.point.x,next.point.y]);show(displayed);
    }catch(e){space=null;sourceTip(e.message);}
  }
  handle.onpointerdown=e=>{
    if(!space||e.button!==0||drag)return;
    e.preventDefault();
    try{
      const {id,index,revision,frame,point}=state;
      drag={id,index,revision,frame,point,pointer:e.pointerId,screen:displayed,client:[e.clientX,e.clientY],source:space.inverse()};
      handle.setPointerCapture(e.pointerId);
    }catch(err){drag=null;sourceTip(err.message);}
  };
  function current(d) {
    return state&&state.id===d.id&&state.index===d.index&&state.revision===d.revision&&state.frame===d.frame;
  }
  function position(e,d){
    if(!current(d))throw Error('姿态、选区或源路径已变化，请重新拖动');
    const screen=[d.screen[0]+e.clientX-d.client[0],d.screen[1]+e.clientY-d.client[1]];
    const source=d.source(screen);
    return {screen,source};
  }
  function finish(){
    const d=drag;drag=null;
    if(d&&handle.hasPointerCapture(d.pointer))handle.releasePointerCapture(d.pointer);
    return d;
  }
  handle.onpointermove=e=>{
    if(!drag||e.pointerId!==drag.pointer)return;
    try{
      const {screen,source}=position(e,drag);
      show(screen);fields(source);hint.hidden=true;
    }catch(err){sourceTip(err.message);}
  };
  handle.onpointerup=async e=>{
    if(!drag||e.pointerId!==drag.pointer)return;
    const d=finish();
    try{
      if(e.clientX===d.client[0]&&e.clientY===d.client[1])return;
      const {source:[x,y]}=position(e,d);
      await commit({op:'point',id:d.id,segment:d.point.segment,role:d.point.role,x,y,expectRevision:d.revision});
      if(state?.id===d.id){
        const index=pointsOf(state.d).findIndex(p=>p.role===d.point.role&&p.segment===d.point.segment);
        if(index>=0&&index!==state.index)await select(d.id,index);
      }
    }catch(err){notify(err.message);}
    finally{restore();}
  };
  function restore(){
    refresh(state);
    if(state)fields([state.point.x,state.point.y]);
  }
  handle.onlostpointercapture=handle.onpointercancel=e=>{if(drag?.pointer===e.pointerId){finish();restore();}};
  return {refresh};
}
