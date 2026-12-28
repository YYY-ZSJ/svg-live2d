import {untangle} from './skin-untangle.mjs';
import {signedArea} from './keyforms.mjs';
import {cageMotion,foldAreaTolerance} from './skin-surface.mjs';
import {refinePositions} from './skin-refinement.mjs';

const passes=96,slack=1e-6;
export const defaultMinimumRatio=.04;
export function checkFoldGuard(skin){
  const g=skin.foldGuard;if(g==null)return;
  const pins=g.pins??[],ratio=g.minRatio??defaultMinimumRatio;
  if(!skin.mesh||typeof g!=='object'||Array.isArray(g)||!Number.isFinite(ratio)||ratio<=0||ratio>.5)
    throw Error('防翻需要材料网格和 (0, 0.5] 的最小面积比');
  if(!Array.isArray(pins)||new Set(pins).size!==pins.length||!pins.every(i=>Number.isInteger(i)&&skin.mesh.vertices[i]))
    throw Error('防翻固定点需为有效且不重复的顶点序号');
}

const area=(points,t)=>signedArea([points[t[0]],points[t[1]],points[t[2]]]);

// Project signed double area onto a positive lower bound. The gradients add up
// to zero, so a free triangle keeps its centroid. Pinned vertices have zero mobility.
function project(points,t,fixed,target){
  const a=points[t[0]],b=points[t[1]],c=points[t[2]];
  const grad=[[b[1]-c[1],c[0]-b[0]],[c[1]-a[1],a[0]-c[0]],[a[1]-b[1],b[0]-a[0]]];
  let mass=0;
  for(let i=0;i<3;i++)if(!fixed.has(t[i]))mass+=grad[i][0]**2+grad[i][1]**2;
  if(mass<=foldAreaTolerance)return;
  const step=(target-signedArea([a,b,c]))/mass;
  for(let i=0;i<3;i++)if(!fixed.has(t[i])){
    const p=points[t[i]];p[0]+=grad[i][0]*step;p[1]+=grad[i][1]*step;
  }
}

export function anchoredVertices(skin,rules=[]){
  const fixed=new Set(skin.foldGuard?.pins);
  for(const rule of rules)for(const side of ['source','target']){
    if(skin.id===rule[side])for(const i of rule[side+'Edge'])fixed.add(i);
  }
  for(const r of [...skin.mesh?.refinements??[]].reverse()){
    if(fixed.has(r.vertex))for(const i of r.from)fixed.add(i);
  }
  return fixed;
}

function condition(points,faces,rest,ratio){
  const unresolved=[];
  let minimum=Infinity,folds=0;
  for(let i=0;i<faces.length;i++){
    const value=area(points,faces[i])/rest[i];
    minimum=Math.min(minimum,value);
    if(value<ratio-slack)unresolved.push(i);
    if(value<=0)folds++;
  }
  return {minimum,folds,unresolved};
}

function improves(a,b){
  if(!Number.isFinite(a.minimum))return false;
  if(a.folds!==b.folds)return a.folds<b.folds;
  if(a.unresolved.length!==b.unresolved.length)return a.unresolved.length<b.unresolved.length;
  return a.minimum>b.minimum;
}

export function bindFoldGuard(skin,rules=[]){
  checkFoldGuard(skin);
  const {mesh,foldGuard:g}=skin,ratio=g.minRatio??defaultMinimumRatio;
  const fixed=anchoredVertices(skin,rules),rest=mesh.triangles.map(t=>area(mesh.vertices,t));
  for(const r of mesh.refinements??[])fixed.add(r.vertex);
  return input=>{
    const initial=condition(input,mesh.triangles,rest,ratio);
    const {minimum:minimumBefore,folds:before}=initial;
    if(!initial.unresolved.length||fixed.size===input.length){
      return {points:input,report:{iterations:0,before,minimumBefore,minimumAfter:minimumBefore,unresolved:initial.unresolved,maxDisplacement:0}};
    }
    let points=input.map(p=>[...p]),iterations=0;
    while(iterations<passes){
      let corrections=0;
      for(let i=0;i<mesh.triangles.length;i++){
        const t=mesh.triangles[i],current=area(points,t);
        if(current>=rest[i]*(ratio-slack))continue;
        project(points,t,fixed,rest[i]*(ratio+slack));corrections++;
      }
      if(!corrections)break;
      refinePositions(mesh,points);iterations++;
    }
    let final=condition(points,mesh.triangles,rest,ratio),recoverySteps=0;
    if(final.unresolved.length){
      const attempt=untangle(mesh,rest,fixed,input,points,ratio);
      const candidate=condition(attempt.points,mesh.triangles,rest,ratio);
      recoverySteps=attempt.steps;
      if(improves(candidate,final)){points=attempt.points;final=candidate;}
    }
    let maxDisplacement=0;
    for(const [i,p] of points.entries()){
      maxDisplacement=Math.max(maxDisplacement,Math.hypot(p[0]-input[i][0],p[1]-input[i][1]));
    }
    return {points,report:{iterations,before,minimumBefore,minimumAfter:final.minimum,unresolved:final.unresolved,maxDisplacement,
      ...(recoverySteps?{recoverySteps}:{})}};
  };
}

export function protectSurface(r,result){
  const {points,report}=r.guard(result.posedVertices);
  if(report.iterations){
    result.posedVertices=points;
    result.motion=cageMotion(r.skin.mesh,points,r.basis,!r.flat);
    result.affine=result.motion.affine;
  }
  return report;
}
