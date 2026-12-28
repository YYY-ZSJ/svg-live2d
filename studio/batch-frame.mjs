// A measured plan has no DOM objects. Record indices follow dependency order.
export function measuredPlan({records,lids}){
  const index=new Map(records.map((r,i)=>[r,i]));
  const rows=records.map(r=>({id:r.id,root:r.root,pureOpacity:r.pureOpacity,isolateAlpha:r.isolateAlpha,
    parent:index.get(r.parent),ancestor:index.get(r.ancestor),outer:index.get(r.outerRecord)}));
  return {rows,lids};
}

// Each reply holds a full Float64 frame. Only meshes clipped against another
// deforming surface need point pairs for random access. Read the rest in place.
const affine=6;
export function frameLayout({records},nested=[]){
  const pairs=new Set(nested.flatMap(l=>[l.surface,...l.outer.map(c=>c.record)]));
  let stride=0;
  const fields=records.map(r=>{
    const alpha=stride++,hidden=stride++,opacity=r.isolateAlpha?stride++:null;
    const base=stride,matrix=base+affine,points=matrix+affine;
    stride=points+2*(r.rest?.length??0);
    return {r,alpha,hidden,opacity,base,matrix,points,packed:!pairs.has(r)};
  });
  return {stride,fields};
}

export function writeSurfaces(layout,states,data,offset){
  for(const field of layout.fields){
    const state=states.get(field.r);
    data[offset+field.alpha]=state.alpha;
    data[offset+field.hidden]=Number(state.hidden);
    if(field.opacity!==null)data[offset+field.opacity]=state.isolatedAlpha;
    data.set(state.base,offset+field.base);
    if(state.matrix)data.set(state.matrix,offset+field.matrix);
    else data[offset+field.matrix]=NaN;
    if(!state.points)continue;
    let j=offset+field.points;
    for(const p of state.points){data[j++]=p[0];data[j++]=p[1];}
  }
}

export function readSurfaces(layout,states,data,offset){
  for(const f of layout.fields){
    const s=states.get(f.r);
    s.alpha=data[offset+f.alpha];s.hidden=!!data[offset+f.hidden];
    if(f.opacity!==null)s.isolatedAlpha=data[offset+f.opacity];
    s.base??=Array(affine);
    s.matrix=Number.isNaN(data[offset+f.matrix])?null:s.matrix??Array(affine);
    for(let j=0;j<affine;j++){
      s.base[j]=data[offset+f.base+j];
      if(s.matrix)s.matrix[j]=data[offset+f.matrix+j];
    }
    if(!f.r.rest)continue;
    if(f.packed){
      const dest=s.points??={length:f.r.rest.length,offset:0,data:null};
      dest.data=data;dest.offset=offset+f.points;
      continue;
    }
    s.points??=s.buffer??f.r.rest.map(()=>[0,0]);
    let j=offset+f.points;
    for(const p of s.points){p[0]=data[j++];p[1]=data[j++];}
  }
}
