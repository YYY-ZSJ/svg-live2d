import {inverseSurfaceMap,materialPoint,posedSurfacePoint} from './exposure-mesh.mjs';

export const project=(matrix,[x,y])=>{
  const p=new DOMPoint(x,y).matrixTransform(matrix);
  if(!Number.isFinite(p.x)||!Number.isFinite(p.y))throw Error('当前坐标系退化');
  return [p.x,p.y];
};

// Each mesh observation maps its material into the root SVG coordinates of its source
// instance. A surrounding mesh then samples that posed result in its own bind space.
export function materialSpace(svg,node,{meshes,folded},alreadyPosed=false) {
  const screen=svg.getScreenCTM(),stack=[];
  let from=alreadyPosed?screen:node.getScreenCTM();
  if(!from)throw Error('当前对象没有绘制坐标');
  for(let el=alreadyPosed?node.parentElement:node;el&&el!==svg;el=el.parentElement){
    const mesh=meshes[el.id];
    if(!mesh||mesh.affine)continue;
    const local=el.getScreenCTM().inverse().multiply(from);
    stack.push({id:el.id,local,map:mesh.surfaceMap});
    from=screen;
  }
  if(!stack.length)return {screen:p=>project(from,p),inverse:()=>p=>project(from.inverse(),p)};
  return {
    screen(p){
      for(const {local,map} of stack)p=posedSurfacePoint(map,project(local,p));
      return project(screen,p);
    },
    inverse(){
      const back=stack.map(({id,local,map})=>{
        try{return {cells:inverseSurfaceMap(map,folded[id]),source:local.inverse()};}
        catch{throw Error('此姿态的网格折叠、重叠或退化，无法唯一定位源点（'+id+'）');}
      }).reverse(),root=screen.inverse();
      return p=>{
        p=project(root,p);
        try{for(const {cells,source} of back)p=project(source,materialPoint(cells,p));}
        catch{throw Error('拖动位置超出当前材料网格');}
        return p;
      };
    }
  };
}
