import {invert,mul,unit} from './geometry.mjs';
import {relativeSpace} from './exposure-render.mjs';
import {drawable} from './drawing-layers.mjs';

const collapsed=[0,0,0,0,0,0];
const flat=m=>Math.abs(m[0]*m[3]-m[1]*m[2])<1e-9;
const frame=({x,y,width,height})=>[width,0,0,height,x,y];

function extend(extent,{x,y,width,height},[a,b,c,d,e,f]){
  const u=a*x+c*y+e,v=b*x+d*y+f;
  extent.x=Math.min(extent.x,u+Math.min(0,a*width)+Math.min(0,c*height));
  extent.y=Math.min(extent.y,v+Math.min(0,b*width)+Math.min(0,d*height));
  extent.r=Math.max(extent.r,u+Math.max(0,a*width)+Math.max(0,c*height));
  extent.t=Math.max(extent.t,v+Math.max(0,b*width)+Math.max(0,d*height));
}

// Reproduce nested SVG getBBox: union the direct children's transformed boxes
// in the parent's axes. A parent rotation cannot undo a child's axis alignment.
function readBox(node,records,branches){
  if(!branches.has(node)){
    const fixed=node.getBBox();
    return ()=>fixed;
  }
  const items=[];
  for(const child of node.children){
    if(!drawable(child)||getComputedStyle(child).display==='none')continue;
    const record=records.get(child);
    if(record?.skin?.mesh)throw Error('随网格改变的裁剪包围框需要 SVG '+child.id);
    const local=relativeSpace(node,child);
    items.push({record,local,read:readBox(child,records,branches)});
  }
  return (world,states)=>{
    if(flat(world))return;
    const inverse=invert(world),extent={x:Infinity,y:Infinity,r:-Infinity,t:-Infinity};
    for(const {record,local,read} of items){
      const state=states.get(record);
      if(state?.hidden)continue;
      const next=state?mul(state.matrix,record.root):mul(world,local);
      const box=read(next,states);
      if(box)extend(extent,box,state?mul(inverse,next):local);
    }
    const {x,y,r,t}=extent;
    if(r>=x&&t>=y)return {x,y,width:r-x,height:t-y};
  };
}

export function maskBox(svg,node,records,owner,box){
  const branches=new Set();
  for(const child of records.keys()){
    if(child===node||!node.contains(child))continue;
    for(let p=child.parentElement;p&&p!==svg;p=p.parentElement)branches.add(p);
  }
  if(!branches.size)return;
  const root=relativeSpace(svg,node),fromRest=invert(mul(root,frame(box)));
  const read=readBox(node,records,branches);
  return states=>{
    const world=mul(states.get(owner)?.matrix??unit,root),posed=read(world,states);
    if(!posed||!posed.width||!posed.height)return collapsed;
    return mul(world,mul(frame(posed),fromRest));
  };
}
