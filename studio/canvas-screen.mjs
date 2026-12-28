// getBoundingClientRect has no axis direction. Recover the two basis vectors
// from CSS, then use the measured bounds for scroll, zoom and transform origins.
function axes(canvas){
  const m=new DOMMatrix();
  for(let node=canvas;node;node=node.assignedSlot??node.parentElement??node.getRootNode().host){
    const {rotate,scale,transform}=getComputedStyle(node);
    if(transform!=='none')m.preMultiplySelf(new DOMMatrix(transform));
    if(scale&&scale!=='none'){
      const [x,y=x]=scale.split(' ').map(Number);
      m.preMultiplySelf(new DOMMatrix().scale(x,y));
    }
    if(rotate&&rotate!=='none')m.preMultiplySelf(new DOMMatrix('rotate('+rotate.replace(/^z /,'')+')'));
  }
  if(!m.is2D)throw Error('挂点查询仅支持平面变换');
  return m;
}

function boxAxis(style,name,start,end){
  const inset=side=>parseFloat(style['padding'+side])+parseFloat(style['border'+side+'Width']);
  const offset=inset(start),extra=offset+inset(end),size=parseFloat(style[name]);
  const outer=style.boxSizing==='border-box'?size:size+extra;
  return {offset,outer,content:outer-extra};
}

function boundsMatrix(canvas){
  const style=getComputedStyle(canvas);
  const x=boxAxis(style,'width','Left','Right'),y=boxAxis(style,'height','Top','Bottom');
  const box=canvas.getBoundingClientRect(),{a,b,c,d}=axes(canvas);
  const sx=box.width/(Math.abs(a)*x.outer+Math.abs(c)*y.outer);
  const sy=box.height/(Math.abs(b)*x.outer+Math.abs(d)*y.outer);
  const left=box.left-sx*(Math.min(0,a)*x.outer+Math.min(0,c)*y.outer);
  const top=box.top-sy*(Math.min(0,b)*x.outer+Math.min(0,d)*y.outer);
  return new DOMMatrix([a*sx,b*sy,c*sx,d*sy,left,top]).translate(x.offset,y.offset).scale(x.content,y.content);
}

// A matrix from drawing-buffer pixels to clientX/clientY, shared with game engines.
export function canvasScreen(canvas,width=canvas.width,height=canvas.height){
  const quad=canvas.getBoxQuads?.({box:'content'})[0];
  let m;
  if(quad){
    const {p1,p2,p3,p4}=quad;
    if(Math.hypot(p2.x+p4.x-p1.x-p3.x,p2.y+p4.y-p1.y-p3.y)>.01)throw Error('挂点查询不支持透视投影');
    m=new DOMMatrix([p2.x-p1.x,p2.y-p1.y,p4.x-p1.x,p4.y-p1.y,p1.x,p1.y]);
  }else m=boundsMatrix(canvas);
  if(!Number.isFinite(m.a*m.d-m.b*m.c)||m.a*m.d===m.b*m.c)throw Error('画布隐藏或坐标系不可逆');
  return m.scale(1/width,1/height);
}
