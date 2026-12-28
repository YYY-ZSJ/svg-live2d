import {pointSpace} from './posed-path-handle.mjs';

// x and y are the board center's offset in units of the scaled board.
// The same material remains centered across window and timeline resizing.
export const fitted={scale:1,x:0,y:0};
const zoom=v=>Math.max(1/8,Math.min(16,v));
const offset=v=>Math.max(-.5,Math.min(.5,v));
export function panView(view,board,dx,dy){
  return {...view,x:offset(view.x+dx/board.width),y:offset(view.y+dy/board.height)};
}

export function zoomView(view,board,scale,dx=0,dy=0){
  const next=zoom(scale);
  return panView({...view,scale:next},board,dx*(view.scale/next-1),dy*(view.scale/next-1));
}

export function frameView(scale,board,stage,bounds){
  const [left,top,right,bottom]=bounds;
  const x=offset(.5-((left+right)/2-board.left)/board.width);
  const y=offset(.5-((top+bottom)/2-board.top)/board.height);
  const fit=Math.min(stage.width/Math.max(1,right-left),stage.height/Math.max(1,bottom-top));
  return {x,y,scale:zoom(.8*scale*fit)};
}

// Map a viewport-sized WebGL surface back to the full drawing rectangle.
export function visibleFrame(stage,board){
  const left=Math.max(0,stage.left-board.left),right=Math.max(0,board.right-stage.right);
  const top=Math.max(0,stage.top-board.top),bottom=Math.max(0,board.bottom-stage.bottom);
  if(!(left||top||right||bottom))return null;
  const w=board.width-left-right,h=board.height-top-bottom;
  if(w<=0||h<=0)return null;
  return {inset:[top,right,bottom,left],rect:[-left/w,-top/h,board.width/w,board.height/h]};
}

// Native path instances inside a deformed mesh do not have a useful DOM
// bounding rectangle. Project their material bounds through the current pose.
export function selectionBounds(svg,selection,pose){
  let left=Infinity,top=Infinity,right=-Infinity,bottom=-Infinity;
  for(const id of selection.ids){
    const node=svg.getElementById(id);
    if(!node?.getBBox)continue;
    const {x,y,width,height}=node.getBBox();
    if(!width&&!height)continue;
    let space;
    try{space=pointSpace(svg,id,pose,id===selection.ids.at(-1)?selection.clipInstance:null);}
    catch{continue;}
    for(const u of [0,.5,1])for(const v of [0,.5,1]){
      try{
        const [px,py]=space.screen([x+width*u,y+height*v]);
        left=Math.min(left,px);right=Math.max(right,px);
        top=Math.min(top,py);bottom=Math.max(bottom,py);
      }catch{/* A mesh can cover only part of the source bounds. */}
    }
  }
  if(!Number.isFinite(left))throw Error('请先选择画布中可见的图层或路径');
  return [left,top,right,bottom];
}
