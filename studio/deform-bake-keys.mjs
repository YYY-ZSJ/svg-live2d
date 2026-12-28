import {deformSkins,topologyId} from './deform-track.mjs';
import {reduceFrames} from './key-reduction.mjs';
import {reductionShare} from './bake-grid.mjs';

function sourceTracks({animation,rig},from,to){
  const placed=new Set((animation.layers??[]).filter(l=>l.enabled&&l.weight&&l.end>=from&&l.start<=to).map(l=>l.clip));
  for(const s of rig.sliders??[])if(s.mix!==0)placed.add(s.clip);
  const rows=new Map();
  for(const owner of [animation,...(animation.clips??[]).filter(c=>placed.has(c.id))]){
    for(const row of owner.propertyTracks??[])if(row.kind==='deform'){
      if(!rows.has(row.target))rows.set(row.target,[]);
      rows.get(row.target).push(row);
    }
  }
  return rows;
}

function select(model,rows,deforms){
  const skins=deformSkins(model.rig),art=new Map(model.rig.meshLinks?.map(l=>[l.id,l.target]));
  if(deforms===true)deforms=[...rows.keys()];
  if(!Array.isArray(deforms)||!deforms.length)throw Error('deforms 请选有主轴、活动层或滑块修形轨的网格');
  const used=new Set();
  return deforms.map(name=>{
    let skin=skins.find(s=>s.id===name);
    if(!skin){
      const matches=skins.filter(s=>(art.get(s.id)??s.target)===name&&rows.has(s.id));
      if(matches.length>1)throw Error('同一原画有多条独立修形轨，请指定网格 ID '+matches.map(s=>s.id).slice(0,4).join('、'));
      skin=matches[0];
    }
    if(!skin){
      const link=model.rig.meshLinks?.find(l=>!l.ownDeform&&(l.target===name||l.id===name));
      if(link)throw Error(name+' 继承源网格修形，请选择 '+link.source);
    }
    if(!skin||!rows.has(skin.id))throw Error('找不到主轴、活动层或滑块修形轨 '+name);
    if(used.has(skin.id))throw Error('重复选择修形网格 '+skin.id);
    used.add(skin.id);return skin;
  });
}

// Track both a vertex's common displacement and the displacement each bone sees.
// A sparse correction may be present in only one layer or one key.
export function deformLayout(model,{from,to,deforms}){
  const rows=sourceTracks(model,from,to);
  let width=0;
  const meshes=select(model,rows,deforms).map(skin=>{
    const bones=skin.mesh.vertices.map(()=>new Set());
    for(const row of rows.get(skin.id))for(const [,values] of row.keys){
      values.forEach((p,i)=>{if(p[2])for(const id of Object.keys(p[2]))bones[i].add(id)});
    }
    const start=width;
    for(const ids of bones)width+=2*(1+ids.size);
    return {target:skin.id,topology:topologyId(skin),bones,start,end:width};
  });
  return {meshes,width};
}

export function packOffsets({meshes,width},deforms){
  const out=new Float64Array(width);
  for(const {target,bones,start} of meshes){
    const values=deforms[target];
    if(!values)continue;
    let k=start;
    for(let i=0;i<bones.length;i++){
      const [x,y,extra]=values[i];
      out[k++]=x;out[k++]=y;
      for(const id of bones[i]){
        const p=extra?.[id];
        out[k++]=x+(p?.[0]??0);out[k++]=y+(p?.[1]??0);
      }
    }
  }
  return out;
}

function unpack({bones,start},data){
  let k=start;
  return bones.map(ids=>{
    const x=data[k++],y=data[k++];
    if(!ids.size)return [x,y];
    const extra=[];
    for(const id of ids){
      const u=data[k++]-x,v=data[k++]-y;
      if(u||v)extra.push([id,[u,v]]);
    }
    return extra.length?[x,y,Object.fromEntries(extra)]:[x,y];
  });
}

export function deviation({start,end},actual,a,b=a,ratio=0){
  let squared=0;
  for(let i=start;i<end;i+=2){
    const x=actual[i]-(a[i]+ratio*(b[i]-a[i]));
    const y=actual[i+1]-(a[i+1]+ratio*(b[i+1]-a[i+1]));
    squared=Math.max(squared,x*x+y*y);
  }
  return Math.sqrt(squared);
}

const maxOutputPairs=500000;

export function deformKeys({meshes},frames,tolerance){
  let count=0;
  return meshes.map((mesh,index)=>{
    const {target,topology}=mesh;
    const kept=reduceFrames(frames,tolerance*reductionShare,(i,j,k)=>{
      const a=frames[i],b=frames[j],c=frames[k];
      return deviation(mesh,c.data,a.data,b.data,(c.time-a.time)/(b.time-a.time));
    },frames);
    count+=kept.length*(mesh.end-mesh.start)/2;
    if(count>maxOutputPairs)throw Error('修形关键帧超过 '+maxOutputPairs+' 对坐标，请拆分时段或减少网格');
    const keys=kept.map(f=>[f.time-frames[0].time,unpack(mesh,f.data),f.hold??'linear']);
    return {id:'deform-'+(index+1),kind:'deform',target,channel:'offsets',topology,keys};
  });
}
