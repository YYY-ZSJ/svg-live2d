import {paintMatte} from './batch-occlusion.mjs';
import {drawable} from './drawing-layers.mjs';
import {crossingMask} from './batch-source-masks.mjs';

// Split at every child, including static artwork between the two endpoints.
// Ordinary subtree order can still change inside a child or outside the span.
export function crossingSpans(svg,rig,targets){
  const spans=new Map();
  for(const rule of rig.crossings??[]){
    let span=spans.get(rule.lower);
    if(!span){
      const parent=svg.getElementById(rule.parent);
      const nodes=[...parent.children].filter(drawable);
      const ids=nodes.map(n=>n.id);
      const members=nodes.slice(ids.indexOf(rule.lower),ids.indexOf(rule.upper)+1);
      for(const child of members){
        targets.add(child.id);
        for(const el of [child,...child.querySelectorAll('*')]){
          const style=getComputedStyle(el);
          if(style.mixBlendMode!=='normal'||style.backdropFilter&&style.backdropFilter!=='none')
            throw Error('局部交换依赖外部背景混合，请使用 SVG '+child.id);
        }
      }
      span={parent,lower:rule.lower,upper:rule.upper,ids:new Set(members.map(n=>n.id)),rules:[]};
      spans.set(rule.lower,span);
    }
    span.rules.push(rule);
  }
  return [...spans.values()];
}

export function bindCrossings(spans,svg,plan,targets,masks,layers,parts){
  if(!spans.length)return;
  const records=new Map(plan.records.map(r=>[r.node,r]));
  for(const span of spans){
    const prefix=parts.path(span.parent);
    const rules=span.rules.map(rule=>{
      const exclusive=span.rules.every(r=>r===rule||r.parameter===rule.parameter&&
        (r.range[1]<rule.range[0]||r.range[0]>rule.range[1]));
      return {rule,layer:crossingMask(svg,span.parent,rule,targets,records,masks,exclusive)};
    });
    const group={rules,prefix,lower:span.lower,upper:span.upper};
    for(const layer of layers){
      const child=layer.groups.find(id=>span.ids.has(id));
      if(!child)continue;
      if(layer.crossing)throw Error('嵌套交叉区间需要 SVG '+child);
      const inner=layer.parts?.slice(prefix.length)??[];
      layer.replays=1;
      for(const effect of inner)if(effect.meshMask)effect.meshMask.replays=1;
      layer.crossing={group,child,inner};
    }
  }
}

const active=(rule,pose)=>pose[rule.parameter]>=rule.range[0]&&pose[rule.parameter]<=rule.range[1];
function pass(layers,effects,draw){
  for(const layer of layers)draw(layer,[...effects,...layer.crossing.inner]);
}

function coverage(masks,outside){
  const first=masks[0];
  if(first.polygon)return {area:states=>({...first.area(states),inverse:outside})};
  return {regions:masks,outside};
}

function paintSpan(layers,start,end,group,pose,draw){
  const masks=group.rules.filter(r=>active(r.rule,pose)&&(r.layer.indices||r.layer.polygon)).map(r=>r.layer);
  if(!masks.length){
    for(let i=start;i<end;i++)draw(layers[i]);
    return;
  }
  const lower=[],upper=[],middle=[],original=layers.slice(start,end);
  for(const layer of original){
    const id=layer.crossing.child;
    (id===group.lower?lower:id===group.upper?upper:middle).push(layer);
  }
  // Blend complementary premultiplied coverages in isolation. Applying a
  // separate opacity to each piece would darken translucent edges twice.
  const common=[...group.prefix,{mode:'normal'}];
  pass(original,[...common,coverage(masks,true)],draw);
  pass([...upper,...middle,...lower],[...common,{...coverage(masks,false),mode:'plus-lighter'}],draw);
}

export function paintLocalOrder(layers,pose,draw){
  for(let i=0;i<layers.length;){
    if(layers[i].matte){i=paintMatte(layers,i,pose,draw);continue;}
    const group=layers[i].crossing?.group;
    if(!group){draw(layers[i++]);continue;}
    let end=i+1;
    while(layers[end]?.crossing?.group===group)end++;
    paintSpan(layers,i,end,group,pose,draw);
    i=end;
  }
}
