import {at,invert,mul,unit} from './geometry.mjs';
import {cageMotion} from './skin-surface.mjs';

const singular=m=>Math.abs(m[0]*m[3]-m[1]*m[2])<1e-9;

// A collapsed SVG ancestor has no visible area. Its children share the remaining
// line coordinate, with the null component left at the authored local position.
export function projectedRelative(parent,delta){
  if(!singular(parent))return mul(invert(parent),delta);
  const [a,b,c,d]=parent,k=a*a+b*b+c*c+d*d;
  if(k===0)return unit;
  const diff=delta.map((v,i)=>v-parent[i]);
  return mul([a/k,c/k,b/k,d/k,0,0],diff).map((v,i)=>v+unit[i]);
}

function commonPlane(skin,spaces){
  let plane;
  for(const row of skin.vertexWeights??[skin.weights]){
    if(!row)return;
    for(const [bone,w] of Object.entries(row)){
      if(!w)continue;
      const m=spaces.get(bone);
      if(!m||plane&&m!==plane)return;
      plane=m;
    }
  }
  return plane;
}

// Area tests and elbow protection use the unprojected garment. Only a shared
// projection can be factored out. Mixed influences keep per-triangle diagnostics.
export function projectionOf(r,spaces){
  if(!r.skin?.mesh||r.ancestor)return;
  const plane=commonPlane(r.skin,spaces);
  if(!plane)return;
  const matrix=mul(r.rootInverse,mul(plane,r.root));
  const edgeOn=singular(matrix);
  return {matrix,edgeOn,mirrored:!edgeOn&&matrix[0]*matrix[3]<matrix[1]*matrix[2]};
}

export function protectProjected(r,result,plane){
  const {matrix,edgeOn}=plane;
  if(edgeOn){
    result.motion.collapsed=result.motion.folds;
    result.motion.folds=[];
    return;
  }
  const back=invert(matrix);
  const original=result.posedVertices.map(p=>at(back,p));
  const {points,report}=r.guard?.(original)??{points:original};
  if(report?.iterations){
    result.posedVertices=points.map(p=>at(matrix,p));
    result.motion=cageMotion(r.skin.mesh,result.posedVertices,r.basis,!r.flat);
    result.affine=result.motion.affine;
  }
  result.motion.folds=cageMotion(r.skin.mesh,points,r.basis,false).folds;
  return report;
}
