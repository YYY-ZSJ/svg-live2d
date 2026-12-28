import {invert,mul} from './geometry.mjs';
import {importDrawing} from './svg-dom.mjs';

const matrix=m=>[m.a,m.b,m.c,m.d,m.e,m.f];

export function sourceMeasurement({x,y,width,height},localToRoot,ancestors){
  const pad=Math.max(1,Math.max(width,height)*.04);
  return {bounds:[x-pad,y-pad,width+pad*2,height+pad*2],localToRoot,
    center:[x+width/2,y+height/2],size:[width,height],ancestors};
}

// Read the unposed drawing once, before generated mesh and clip wrappers exist.
export function measureSources(model,ids){
  const host=document.createElement('div');
  Object.assign(host.style,{position:'fixed',left:'-100000px',top:'0',width:model.view[2]+'px',height:model.view[3]+'px',visibility:'hidden'});
  document.body.append(host);
  try{
    const root=importDrawing(host.attachShadow({mode:'open'}),model.source.svg,model.view,model.resources);
    const inverse=invert(matrix(root.getScreenCTM())),rows=new Map();
    for(const id of ids){
      const e=root.getElementById(id);
      if(!e||typeof e.getBBox!=='function')throw Error('请选中可绘制的 SVG 对象 '+id);
      const box=e.getBBox(),localToRoot=mul(inverse,matrix(e.getScreenCTM()));
      const ancestors=[];
      for(let a=e.parentElement;a&&a!==root;a=a.parentElement)if(a.id)ancestors.push(a.id);
      rows.set(id,sourceMeasurement(box,localToRoot,ancestors));
    }
    return rows;
  }finally{host.remove();}
}

export function measureModelingSource(model,id){
  return measureSources(model,[id]).get(id);
}
