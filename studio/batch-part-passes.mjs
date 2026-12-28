// Draw order between actors is observable wherever their windows intersect.
// For disjoint windows the same effect stack can run one pass per layer.
const pixel=v=>Math.ceil(Math.fround(v)-.5);
const overlap=([x,y,r,t],[u,v,s,w])=>x<s&&u<r&&y<w&&v<t;
function compatible(a,b){
  if(a===b)return true;
  return !!a&&!!b&&(a.mode??'normal')===(b.mode??'normal')&&
    (a.alphaMode??'over')===(b.alphaMode??'over')&&a.stencil?.page===b.stencil?.page;
}

// Ordinary, non-nested layers can share a pass even when an actor has
// fewer effects. An empty layer contributes transparent black under "over".
function flatPage(steps){
  // An actor with no isolated effects draws directly into the multisampled canvas.
  if(steps.length===2||!steps.at(-1).rule?.actor)return;
  let page=null;
  for(let i=1;i<steps.length-1;i+=2){
    const rule=steps[i+1].rule;
    if(steps[i].rule||!rule||(rule.mode??'normal')!=='normal'||(rule.alphaMode??'over')!=='over')return;
    const next=rule.stencil?.page;
    if(next==null)continue;
    if(page!=null&&page!==next)return;
    page=next;
  }
  return page;
}

const emptyOpen={draws:[]},emptyClose={draws:[],rule:{mode:'normal'},alpha:0};
function align(group){
  const size=Math.max(...group.map(a=>a.steps.length));
  for(const {steps} of group){
    while(steps.length<size)steps.splice(steps.length-1,0,emptyOpen,emptyClose);
  }
}

// An actor may move earlier only past groups fully disjoint from it. The first
// overlap is an ordering barrier even if the groups use different programs.
function assignGroups(records,capacity){
  const groups=[];
  for(const actor of records){
    let destination;
    actor.page=flatPage(actor.steps);
    for(let i=groups.length-1;i>=0;i--){
      const group=groups[i],steps=group[0].steps;
      if(group.some(other=>overlap(other.clip,actor.clip)))break;
      if(group.length>=capacity)continue;
      if(actor.page!==undefined&&group[0].page===actor.page){destination=group;break;}
      if(steps.length!==actor.steps.length)continue;
      if(steps.every((s,j)=>compatible(s.rule,actor.steps[j].rule))){
        destination=group;break;
      }
    }
    if(destination)destination.push(actor);
    else groups.push([actor]);
  }
  return groups;
}

// Each actor supplies an ordered queue. Disjoint clips may share the next
// texture page, but no item can pass a preceding draw in its own queue.
function drawQueues(group,index,draw,multiplePages){
  if(!multiplePages||group.length===1){
    for(const actor of group)for(const args of actor.steps[index].draws)draw(...args);
    return;
  }
  const queues=group.map(actor=>({items:actor.steps[index].draws,next:0}));
  let first=0;
  while(first<queues.length){
    const head=queues[first];
    if(head.next===head.items.length){first++;continue;}
    const page=head.items[head.next][1].page;
    for(const q of queues){
      while(q.next<q.items.length&&q.items[q.next][1].page===page)draw(...q.items[q.next++]);
    }
  }
}

export function partPasses(sink,capacity,multiplePages=false){
  const records=[];
  function open(clip){
    if(clip)records.push({clip:clip.map(pixel),steps:[]});
    records.at(-1).steps.push({draws:[]});
  }
  function close(rule,alpha,mask,viewport,maskTransform,tint){
    records.at(-1).steps.push({rule,alpha,mask,viewport,maskTransform,tint,draws:[]});
  }
  function draw(...args){
    records.at(-1).steps.at(-1).draws.push(args);
  }
  function flush(){
    for(const group of assignGroups(records,capacity)){
      if(group.length>1&&group[0].page!==undefined)align(group);
      if(group[0].steps.length===2&&group[0].steps[1].rule?.actor){
        drawQueues(group,0,sink.draw,multiplePages);
        continue;
      }
      const clips=group.map(actor=>actor.clip);
      for(const [i,step] of group[0].steps.entries()){
        if(step.rule)sink.close(step.rule,group.map(actor=>actor.steps[i]));
        else sink.open(i===0?clips:null);
        drawQueues(group,i,sink.draw,multiplePages);
      }
    }
    records.length=0;
  }
  return {open,close,draw,flush,reset:()=>records.length=0};
}
