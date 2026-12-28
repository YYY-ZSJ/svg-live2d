import {fields} from './ai-cues.mjs';

const defaultKeys=4,maxKeys=12;

export function outlineOptions(rig,option){
  if(option===undefined||option===false)return;
  const {parameter,cursor=0,limit=defaultKeys}=option===true?{}:
    fields(option,['parameter','cursor','limit'],'points.outlines');
  if(parameter!==undefined&&(typeof parameter!=='string'||!Object.hasOwn(rig.parameters,parameter)))
    throw Error('points.outlines.parameter 需要已有参数名');
  if(!Number.isSafeInteger(cursor)||cursor<0||!Number.isInteger(limit)||limit<1||limit>maxKeys)
    throw Error('points.outlines.cursor 从 0 开始，limit 为 1 至 '+maxKeys+' 的整数');
  return {parameter,cursor,limit};
}

// One key page per path, across all forms touching the current point page.
// Keep a slot for an empty lattice so its addresses can still be remapped.
function keyPage(rows,{cursor,limit}){
  const outlines=[];
  let total=0;
  for(const {form,indices,slots,hits} of rows){
    if(!indices.length)continue;
    const start=total;
    total+=Math.max(1,form.keys.length);
    if(total<=cursor||start>=cursor+limit)continue;
    const keys=form.keys.slice(Math.max(0,cursor-start),cursor+limit-start).map(({at,value,locked,generated})=>({
      at:[...at],offsets:slots.map(i=>[...value.offsets[i]]),...locked&&{locked:true},...generated&&{generated:true}
    }));
    outlines.push({id:form.id,axes:form.axes.map(a=>a.parameter),bound:form.refs.length,hits,indices,keys});
  }
  return {outlines,...total>cursor+limit&&{nextOutline:cursor+limit}};
}

// Address by segment and role, never by position. Coincident controls may
// move independently and a single control may be shared by several forms.
export function outlineSelection(forms,option){
  const addresses=new Map(),rows=[];
  for(const form of forms){
    if(option.parameter!==undefined&&!form.axes.some(a=>a.parameter===option.parameter))continue;
    const row={form,hits:0,indices:[],slots:[]};
    rows.push(row);
    form.refs.forEach((ref,index)=>{
      const address=ref.join();
      if(!addresses.has(address))addresses.set(address,[]);
      addresses.get(address).push([row,index]);
    });
  }
  function select({segment,role},i,onPage){
    const bindings=addresses.get(segment+','+role);
    if(!bindings)return false;
    for(const [row,slot] of bindings){
      row.hits++;
      if(onPage){row.indices.push(i);row.slots.push(slot);}
    }
    return true;
  }
  return {select,page:()=>keyPage(rows,option)};
}
