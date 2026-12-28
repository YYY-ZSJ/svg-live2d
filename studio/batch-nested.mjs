import {mul,triangleFrame} from './geometry.mjs';
import {triangleArea} from './keyforms.mjs';
import {cageIndex,matchTriangles} from './batch-cage-index.mjs';
import {nearEdge,transform,polygon,intersect} from './triangle-clip.mjs';

export function cageStack(rig,projected){
  const cages=new Map(),moving=new Set(projected);
  for(const f of rig.forms??[])if(f.keys.some(k=>Object.keys(k.value).some(key=>key!=='visible'&&key!=='opacity')))moving.add(f.target);
  return parents=>{
    const active=parents.filter(r=>r.skin||r.control||moving.has(r.id));
    const last=active.at(-1),surface=last?.skin?.mesh?last:undefined;
    const outer=[];
    for(const record of active)if(record!==surface&&record.skin?.mesh){
      if(!cages.has(record))cages.set(record,{record,...cageIndex(record)});
      outer.unshift(cages.get(record));
    }
    return {surface,outer:outer.length?outer:undefined};
  };
}

function append(out,start,poly,n,pose){
  for(let i=0;i<n;i++){
    const p=poly[i],j=start+i,uv=out.uv[j]??=[0,0];
    transform(out.positions[j]??=[0,0],pose,p);
    uv[0]=p[2];uv[1]=p[3];
    if(i>1&&Math.abs(triangleArea(poly[0],poly[i-1],p))>nearEdge)out.indices.push(start,j-1,j);
  }
}

// The index is shared by the atlas. Only one actor writes each scratch buffer.
function materialPass({record,cells,root},state){
  const local=[],items=cells.map(()=>[]),a=polygon(),b=polygon();
  const out={positions:[],uv:[],indices:[]};
  return input=>{
    if(state.matrix)return input;
    const {matrix,positions,indices,uv}=input,back=mul(record.rootInverse,matrix);
    for(let i=0;i<positions.length;i++)transform(local[i]??=[0,0],back,positions[i]);
    matchTriangles(root,local,indices,items);
    let start=0;
    out.indices.length=0;out.matrix=state.base;
    for(const cell of cells){
      let pose;
      for(const i of items[cell.index]){
        const n=intersect(a,b,cell.inverse,local,indices,uv,i);
        if(n<3)continue;
        const p=state.points;
        pose??=triangleFrame([p[cell.i],p[cell.j],p[cell.k]]);
        append(out,start,b,n,pose);start+=n;
      }
    }
    out.positions.length=out.uv.length=start;
    return out;
  };
}

// Affine ancestors are included in each child's base. Only cross the non-affine
// ancestors, from the nearest outwards, each in its own bind space.
export function bindNested(layer,states){
  const mesh=states.get(layer.surface),owner=states.get(layer.owner);
  const passes=layer.outer.map(cage=>materialPass(cage,states.get(cage.record)));
  return ()=>{
    if(!owner.alpha)return;
    const input={positions:mesh?.points??layer.positions,uv:layer.uv,indices:layer.indices,matrix:mesh?.base??owner.matrix};
    const shape=passes.reduce((current,pass)=>pass(current),input);
    if(shape!==input)return {...shape,sourceLayer:layer,page:layer.page};
  };
}
