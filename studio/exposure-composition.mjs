// A common SVG group's opacity is applied after its members have occluded one another.
// Only coverage probes use these group levels. Beauty renders always keep the authored opacity.
export function groupCoverage(svg,material,front,sourceObjects=null) {
  const groups=[];
  let depth=0;
  for(let n=material;n;n=n.parentElement,depth++){
    const style=getComputedStyle(n),opacity=Number(style.opacity);
    if(style.filter!=='none')throw Error('带滤镜的衣料需单独核实材质覆盖');
    if(depth>0&&opacity!==1){
      if(!opacity)throw Error('此姿态的衣料组完全透明，没有可见材质证据');
      if(!['svg','g','a','switch'].includes(n.localName)||style.mixBlendMode!=='normal')throw Error('此透明组使用独立的混合或引用方式，需单独核实');
      const id=n.id&&(!sourceObjects||sourceObjects.has(n.id))?n.id:null;
      groups.push({depth,id,opacity,sharedWithFront:n.contains(front)});
    }
    if(n===svg)break;
  }
  if(!groups.length)return null;
  const authored=[front,...front.querySelectorAll('*')];
  for(let n=front.parentElement;n&&n!==svg;n=n.parentElement)authored.push(n);
  if(authored.some(n=>getComputedStyle(n).mixBlendMode!=='normal'))throw Error('前件使用混合模式，需核实它对后件留下的颜色贡献');
  return {material:material.id,groups};
}
export function beforeGroupOpacity(copy,frame) {
  if(!frame)return;
  let n=copy.getElementById(frame.material),depth=0;
  for(const group of frame.groups){
    while(n&&depth<group.depth){n=n.parentElement;depth++;}
    if(!n||group.id&&n.id!==group.id)throw Error('取样副本的组合层级已改变');
    n.style.setProperty('opacity','1','important');
  }
}
