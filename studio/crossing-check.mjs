const nonPaint=new Set(['defs','title','desc','style','metadata','linearGradient','radialGradient','pattern','symbol','clipPath','mask','marker','filter']);
const usable=new Set(['g','a','path','rect','circle','ellipse','line','polygon','polyline','text','use','image']);
export function checkCrossings(model,index){
  const rules=model.rig.crossings??[];
  if(!Array.isArray(rules))throw Error('区域绘序配置应为列表');
  const partner=new Map(),ids=new Set();
  for(const c of rules){
    const p=model.rig.parameters[c.parameter];
    if(typeof c.id!=='string'||!c.id.trim()||ids.has(c.id)||!p||!Array.isArray(c.range)||c.range.length!==2||!c.range.every(Number.isFinite)||c.range[0]<p.min||c.range[1]>p.max||c.range[0]>c.range[1])throw Error('区域绘序 ID、控制参数或范围无效');
    ids.add(c.id);
    if(!Array.isArray(c.region)||c.region.length!==4||!c.region.every(Number.isFinite)||c.region[2]<=0||c.region[3]<=0)throw Error('区域绘序需要父局部矩形 x,y,宽,高');
    const parent=index.get(c.parent);
    if(!parent||!['svg','g','a'].includes(parent[0])||![c.lower,c.upper].every(id=>usable.has(index.get(id)?.[0])))throw Error('区域绘序需要可绘制的两个对象和原稿父组');
    const list=parent.slice(2).filter(n=>Array.isArray(n)&&!nonPaint.has(n[0])).map(n=>n[1].id),i=list.indexOf(c.lower);
    if(i<0||list[i+1]!==c.upper)throw Error('请按原稿先后选择同级相邻的两个绘制对象');
    for(const [id,other] of [[c.lower,c.upper],[c.upper,c.lower]]){
      if(partner.has(id)&&partner.get(id)!==other)throw Error('同一个对象参与多组交换，请在原稿中拆分绘制片段');
      partner.set(id,other);
    }
    if((model.rig.orders??[]).some(o=>o.parent===c.parent&&o.targets.some(t=>t===c.lower||t===c.upper)))throw Error('同一对片段不能同时由父级绘序和局部交换控制');
  }
}
