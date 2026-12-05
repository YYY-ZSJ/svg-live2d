import {checkCoverage} from './crossing-coverage.mjs';
const nonPaint=new Set(['defs','title','desc','style','metadata','linearGradient','radialGradient','pattern','symbol','clipPath','mask','marker','filter']);
const usable=new Set(['g','a','path','rect','circle','ellipse','line','polygon','polyline','text','use','image']);
export const crossingDrawings=parent=>parent.slice(2).filter(n=>Array.isArray(n)&&!nonPaint.has(n[0])).map(n=>n[1].id);
export function checkCrossings(model,index){
  const rules=model.rig.crossings??[];
  if(!Array.isArray(rules))throw Error('区域绘序配置应为列表');
  const spans=new Map(),ids=new Set();
  for(const c of rules){
    const p=model.rig.parameters[c.parameter];
    if(typeof c.id!=='string'||!c.id.trim()||ids.has(c.id)||!p||!Array.isArray(c.range)||c.range.length!==2||!c.range.every(Number.isFinite)||c.range[0]<p.min||c.range[1]>p.max||c.range[0]>c.range[1])throw Error('区域绘序 ID、控制参数或范围无效');
    ids.add(c.id);
    if(c.coverage!==undefined)checkCoverage(c.coverage,c);
    if(c.stencil!==undefined){
      const stencil=index.get(c.stencil);
      if(c.region!==undefined||stencil?.[0]!=='clipPath'||(stencil[1].clipPathUnits??'userSpaceOnUse')!=='userSpaceOnUse')
        throw Error('区域绘序轮廓需要父局部 userSpaceOnUse 裁剪资源，并选择一种区域定义');
    }else if(!Array.isArray(c.region)||c.region.length!==4||!c.region.every(Number.isFinite)||c.region[2]<=0||c.region[3]<=0)throw Error('区域绘序需要父局部矩形 x,y,宽,高');
    const parent=index.get(c.parent);
    if(!parent||!['svg','g','a'].includes(parent[0])||![c.lower,c.upper].every(id=>usable.has(index.get(id)?.[0])))throw Error('区域绘序需要可绘制的两个对象和原稿父组');
    const list=crossingDrawings(parent),lo=list.indexOf(c.lower),hi=list.indexOf(c.upper);
    if(lo<0||hi<=lo)throw Error('请按原稿先后选择同一父组的两个绘制对象');
    const drawings=list.slice(lo,hi+1);
    if(drawings.some(id=>!id))throw Error('交换区间中的源绘图需要稳定 ID，请先为中间绘片命名');
    const key=JSON.stringify([c.parent,c.lower,c.upper]);
    for(const id of drawings){
      if(spans.has(id)&&spans.get(id)!==key)throw Error('多个不同交换区间覆盖同一绘片，请拆分绘制片段或合并局部规则');
      spans.set(id,key);
    }
    if((model.rig.orders??[]).some(o=>o.parent===c.parent&&o.targets.some(t=>drawings.includes(t))))throw Error('同一绘序区间不能同时由父级绘序和局部交换控制');
  }
}
