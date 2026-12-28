import {invert} from './geometry.mjs';
import {captureLegacyAnchors} from './rig-commands.mjs';
import {layoutGeometry,unionBounds} from './vector-layout-geometry.mjs';

const edges=['left','top','right','bottom','center-x','center-y'];
function extent(bounds,edge) {
  const i=edges.indexOf(edge);
  if(i<0)throw Error('对齐边界无效');
  return i<4?bounds[i]:(bounds[i-4]+bounds[i-2])/2;
}

export function boxSelection(model,index,rect,{mode='contains'}={}) {
  return selectionInBox(layoutGeometry(model,index),rect,mode);
}
export function boxFilter(rect,mode){
  if(!Array.isArray(rect)||rect.length!==4||!rect.every(Number.isFinite)||!['contains','intersects'].includes(mode))throw Error('框选需要有效的根坐标矩形与包含方式');
  const [left,top,right,bottom]=[Math.min(rect[0],rect[2]),Math.min(rect[1],rect[3]),Math.max(rect[0],rect[2]),Math.max(rect[1],rect[3])];
  return bounds=>{
    if(!bounds)return false;
    const [x,y,r,b]=bounds;
    return mode==='contains' ? x>=left&&y>=top&&r<=right&&b<=bottom : x<=right&&r>=left&&y<=bottom&&b>=top;
  };
}

export function selectionInBox(scene,rect,mode){
  const match=boxFilter(rect,mode),hits=[];
  for(const {id,group,bounds} of scene.entries.values())if(!group&&match(bounds))hits.push(id);
  return hits;
}

function selectedItems(scene,ids) {
  if(!Array.isArray(ids)||!ids.length||ids.some(id=>typeof id!=='string'))throw Error('请先选择需要编辑的 SVG 对象');
  const wanted=new Set(ids),items=[];
  for(const id of wanted) {
    const item=scene.entries.get(id);
    if(!item)throw Error('找不到可排版的源对象 '+id);
    let parent=item.ancestor;
    while(parent&&!wanted.has(parent.id))parent=parent.ancestor;
    if(!parent)items.push(item);
  }
  return items;
}
function requireBounds(item){
  if(!item?.bounds||item.error)throw Error((item?.id??'对象')+' 的几何范围不可用：'+(item?.error??'没有非空图形'));
  return item.bounds;
}

function shifts(model,scene,items,cmd){
  const vectors=new Map(),set=(item,axis,value)=>vectors.set(item.id,axis===0?[value,0]:[0,value]);
  if(cmd.op==='selection.move'){
    if(![cmd.dx,cmd.dy].every(Number.isFinite))throw Error('位移必须是有限根坐标值');
    for(const it of items)vectors.set(it.id,[cmd.dx,cmd.dy]);
  }else if(cmd.op==='selection.align'){
    if(!edges.includes(cmd.edge))throw Error('对齐边界无效');
    const axis=['top','bottom','center-y'].includes(cmd.edge)?1:0;
    const box=cmd.relativeTo??'selection';
    let reference,pinned;
    if(box==='selection')reference=unionBounds(items.map(requireBounds));
    else if(box==='page'){const [x,y,w,h]=model.view;reference=[x,y,x+w,y+h];}
    else {
      pinned=scene.entries.get(box);reference=requireBounds(pinned);
      while(pinned&&!items.includes(pinned))pinned=pinned.ancestor;
    }
    for(const it of items)if(it!==pinned)set(it,axis,extent(reference,cmd.edge)-extent(requireBounds(it),cmd.edge));
  }else{
    const axis=['x','y'].indexOf(cmd.axis);
    if(axis<0||items.length<3)throw Error('等距分布需要至少三个独立对象和 x 或 y 轴');
    items.forEach(requireBounds);
    const sorted=[...items].sort((a,b)=>a.bounds[axis]-b.bounds[axis]||a.bounds[axis+2]-b.bounds[axis+2]||a.id.localeCompare(b.id));
    const size=it=>it.bounds[axis+2]-it.bounds[axis],first=sorted[0],last=sorted.at(-1);
    const gap=(last.bounds[axis+2]-first.bounds[axis]-sorted.reduce((sum,it)=>sum+size(it),0))/(items.length-1);
    let next=first.bounds[axis+2]+gap;
    for(const it of sorted.slice(1,-1)){set(it,axis,next-it.bounds[axis]);next+=size(it)+gap;}
  }
  return vectors;
}

export function planSelection(model,index,cmd){
  if(!['selection.move','selection.align','selection.distribute'].includes(cmd.op))return null;
  if(!Array.isArray(cmd.ids)||!cmd.ids.length)throw Error('请先选择需要编辑的 SVG 对象');
  const scene=layoutGeometry(model,index,{ids:cmd.relativeTo?[...cmd.ids,cmd.relativeTo]:cmd.ids,measure:cmd.op!=='selection.move'});
  const items=selectedItems(scene,cmd.ids),vectors=shifts(model,scene,items,cmd),edits=[],anchors=new Map();
  for(const it of items){
    const move=vectors.get(it.id);if(!move||move.every(v=>Math.abs(v)<1e-12))continue;
    if(!it.matrix)throw Error(it.id+' 的局部坐标不可用：'+(it.error??'无法测量'));
    const inv=invert(it.parent),[dx,dy]=move,x=inv[0]*dx+inv[2]*dy,y=inv[1]*dx+inv[3]*dy;
    const before=it.node[1].transform??null,after='translate('+x+' '+y+')'+(before?' '+before:'');
    for(const d of captureLegacyAnchors(model,index,{op:'transform',id:it.id}))anchors.set(JSON.stringify(d.path),d);
    edits.push({scope:'attr',id:it.id,key:'transform',before,after});
  }
  return [...anchors.values(),...edits];
}
