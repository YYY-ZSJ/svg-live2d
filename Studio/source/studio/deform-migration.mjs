import {setValue} from './change-data.mjs';
import {topologyId} from './deform-track.mjs';
import {interpolate} from './skin-refinement.mjs';
import {transferInfluences} from './skin-influences.mjs';

export function migrateDeforms(model,records){
  const {rig,animation}=model,edits=[];
  const linked=new Map((rig.meshLinks??[]).filter(l=>l.ownDeform).map(l=>[l.id,l.source]));
  function migrate(owner,path){
    owner.propertyTracks?.forEach((row,i)=>{
      const r=row.kind==='deform'&&records.get(linked.get(row.target)??row.target);
      if(!r)return;
      if(row.topology!==r.before)throw Error('原始变形帧与网格不符 '+row.id);
      r.report?.tracks.push({clip:owner===animation?null:owner.id,id:row.id,keys:row.keys.length});
      const p=[...path,'propertyTracks',i];
      if(!r.vectors)edits.push(setValue(model,[...p,'topology'],r.after));
      else{
        const keys=row.keys.map(([time,v,...curve])=>[time,r.vectors(v,{clip:owner.id,track:row.id,time}),...curve]);
        edits.push(setValue(model,p,{...row,topology:r.after,keys}));
      }
    });
  }
  migrate(animation,['animation']);
  animation.clips?.forEach((clip,i)=>migrate(clip,['animation','clips',i]));
  return edits;
}

// Local tools retain every old vertex index. Only the appended values need interpolation.
export function localDeforms(model,old,{skin,copies}){
  const before=topologyId(old),after=topologyId(skin);
  if(before===after)return [];
  let vectors;
  if(copies)vectors=src=>[...src,...copies.map(i=>structuredClone(src[i]))];
  else if(old.mesh.vertices.length!==skin.mesh.vertices.length){
    const rule=skin.mesh.refinements.at(-1);
    vectors=src=>{
      const v=interpolate(src,rule.from,rule.weights);
      if(src.some(p=>p[2])){
        const [extra]=transferInfluences(old,src.map(p=>p[2]),{rows:[rule]});
        if(Object.keys(extra).length)v.push(extra);
      }
      return [...src,v];
    };
  }
  return migrateDeforms(model,new Map([[old.id,{before,after,vectors}]]));
}

export function releasedDeforms(model,old,updated,skin){
  if(updated===skin||!old.mesh||topologyId(updated)!==topologyId(old))return [];
  return localDeforms(model,old,{skin});
}
