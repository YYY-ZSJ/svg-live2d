import {heldConstraint} from './animated-constraints.mjs';
import {listSplice,setValue} from './change-data.mjs';

export const keyTime=k=>Array.isArray(k)?k[0]:k.time??k.at;
export const keyCurve=k=>Array.isArray(k)?k[2]:k.curve;
export const canEase=r=>!['slot','order','events'].includes(r.type)&&!(r.type==='constraint'&&heldConstraint(r.channel));
export const defaultEase=r=>!canEase(r)?'step':['param','partner','effect'].includes(r.type)?'smooth':'linear';
const fieldNames={angle:'旋转',offsets:'位移',alpha:'透明度',sequence:'层序',mix:'混合',scale:'缩放',attachment:'选项'};

export function timelineRows(owner){
  const list=[];
  function numeric(type,target,keys,path,label=target,rule){
    list.push({id:type+':'+target,label,path,keys,type,target,rule});
  }
  for(const [name,keys] of Object.entries(owner.tracks)){
    const rule=owner.mix?.channels[name];
    numeric('param',name,keys,['tracks',name],name,rule);
    if(rule?.partner)numeric('partner',name,rule.partner.keys,['mix','channels',name,'partner','keys'],name+' · 联动',rule.partner);
  }
  for(const [id,keys] of Object.entries(owner.mix?.effects??{}))numeric('effect',id,keys,['mix','effects',id],id+' · 效果');
  for(const field of ['propertyTracks','materials']){
    for(const [i,r] of (owner[field]??[]).entries()){
      const type=field==='materials'?'material':r.kind;
      const label=r.target+' · '+(fieldNames[r.channel]??r.channel??r.id);
      list.push({id:type+':'+r.id,label,type,channel:r.channel,target:r.target,path:[field,i,'keys'],keys:r.keys,record:r});
    }
  }
  if(owner.events?.length)list.push({id:'events',label:'事件',type:'events',path:['events'],keys:owner.events});
  return list;
}

export function matchRow(rows,source,requested){
  if(requested){
    const row=rows.find(r=>r.id===requested);
    if(!row)throw Error('缺少复制目标轨 '+requested);
    return row;
  }
  if(!source.record)return rows.find(r=>r.id===source.id);
  return rows.find(r=>r.type===source.type&&r.target===source.target&&r.channel===source.channel&&
    (r.type!=='material'||r.id===source.id));
}

// Insert new tracks together. Appending separately would give every splice the
// same index and reverse material compositing order on a fresh destination.
export function rowChanges(model,{owner,path},outputs){
  const changes=[],append=new Map();
  for(const {row,keys,create} of outputs){
    if(!create||!row.record){
      if(create&&['partner','effect'].includes(row.type))throw Error('目标片段需要对应的关联曲线 '+row.label);
      changes.push(setValue(model,[...path,...row.path],keys));continue;
    }
    const field=row.path[0],list=owner[field];
    if(list?.some(r=>r.id===row.record.id))throw Error('目标片段已有其他用途的轨道 ID '+row.record.id);
    if(!append.has(field))append.set(field,[]);
    append.get(field).push({...row.record,keys});
  }
  for(const [field,items] of append){
    const list=owner[field],p=[...path,field];
    changes.push(list?listSplice(model,p,list.length,0,items):setValue(model,p,items));
  }
  return changes;
}
