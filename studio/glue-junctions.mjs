// Resolve only vertices touched by several stations. At a given adhesion level,
// every tighter connection already shares a center. Integrating these hard joins
// over levels gives continuous release, including a completely free vertex.
const mix=(a,b,t)=>[a[0]+t*(b[0]-a[0]),a[1]+t*(b[1]-a[1])];
const logTolerance=1e-9;
export const maxGlueResidual=1e-6;

function vertex(point){
  const v={point,share:0,x:0,y:0};
  v.group={members:[v],center:point,mean:point,x:0,y:0,level:1,mass:0,pins:0};
  return v;
}

// Only the smaller component is relabelled. Member displacements and log
// priorities are relative to their group, so a long chain stays O(n log n).
function move(group,center,amount){
  group.x+=(group.level-amount)*group.center[0];
  group.y+=(group.level-amount)*group.center[1];
  group.level=amount;
  group.center=center;
}

function released({group,x,y,point,pin},amount){
  if(pin)return [pin[0]-amount*point[0],pin[1]-amount*point[1]];
  const level=group.level-amount;
  return [x+group.x+level*group.center[0],y+group.y+level*group.center[1]];
}

function hold(node,amount){
  if(node.pin)return;
  const {point,group}=node,open=released(node,amount);
  node.pin=amount===1||group.members.length===1?point:
    [open[0]+amount*point[0],open[1]+amount*point[1]];
  // The fixed center belongs to this level. The output point can itself have
  // moved at a tighter level and will be overwritten during final placement.
  group.fixed=group.pins?mix(group.fixed,point,1/(group.pins+1)):[...point];
  group.pins++;
}

function join(p,q,c,ratio){
  const a=p.group,b=q.group;
  const shift=p.share-q.share-ratio;
  if(a===b){
    if(!a.pins&&Math.abs(shift)>logTolerance)a.conflict??={id:c.id,station:c.station};
    if(a.pins||a.conflict)move(a,a.fixed??a.mean,c.amount);
    return;
  }
  // Relative priorities multiply down a chain. Log sums keep extreme ratios finite.
  const bm=b.mass+shift;
  a.mean=mix(a.mean,b.mean,b.members.length/(a.members.length+b.members.length));
  if(b.pins)a.fixed=a.pins?mix(a.fixed,b.fixed,b.pins/(a.pins+b.pins)):b.fixed;
  a.pins+=b.pins;
  a.conflict??=b.conflict;
  const center=a.fixed??(a.conflict?a.mean:mix(a.center,b.center,1/(1+Math.exp(a.mass-bm))));
  move(a,center,c.amount);
  move(b,center,c.amount);
  a.mass=Math.max(a.mass,bm)+Math.log1p(Math.exp(-Math.abs(a.mass-bm)));
  for(const v of b.members){
    v.group=a;v.share+=shift;v.x+=b.x-a.x;v.y+=b.y-a.y;
    a.members.push(v);
  }
}

export function solveJunctions(list){
  const nodes=new Map();
  function node(point){
    if(!nodes.has(point))nodes.set(point,vertex(point));
    return nodes.get(point);
  }
  list.sort((a,b)=>b.amount-a.amount||(a.id<b.id?-1:a.id>b.id?1:a.station-b.station));
  for(let start=0;start<list.length;){
    const amount=list[start].amount;
    let end=start;
    // Measure the open side of a joint before applying any ties of equal strength.
    // A tighter alternate path may already have closed it. Keep its requested
    // opening for diagnostics instead of silently reporting a satisfied joint.
    while(end<list.length&&list[end].amount===amount){
      const c=list[end++],p=node(c.p),q=node(c.q);
      if(p.group===q.group){c.blocked=true;continue;}
      const from=released(p,amount),to=released(q,amount);
      c.dx=to[0]-from[0];c.dy=to[1]-from[1];
    }
    for(;start<end;start++){
      const c=list[start],p=nodes.get(c.p),q=nodes.get(c.q);
      if(!c.a)hold(p,amount);
      if(!c.b)hold(q,amount);
      const ratio=c.a&&c.b?Math.log(c.b)-Math.log(c.a):0;
      if(p.group.members.length>=q.group.members.length)join(p,q,c,ratio);
      else join(q,p,c,-ratio);
    }
  }
  for(const [point,v] of nodes){
    const target=v.pin??released(v,0);
    point[0]=target[0];point[1]=target[1];
  }
  // Editing a tighter edge can block a different one at the same corner.
  // Locate that edge for every participating seam without flagging other corners.
  for(const c of list){
    const group=nodes.get(c.p).group;
    c.junction=group;
    const error=Math.hypot(c.q[0]-c.p[0]-c.dx,c.q[1]-c.p[1]-c.dy);
    if(error>(group.issue?.error??maxGlueResidual)){
      const cause=c.blocked?'lockedPath':group.pins>1?'fixed':'precision';
      group.issue={id:c.id,station:c.station,cause,error};
    }
  }
}
