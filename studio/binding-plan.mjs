// Expand only explicit choices. Geometry, exclusivity, transforms and rig ownership
// remain checked by the ordinary Studio command handlers during preview and apply.
const reviewFields=['as','owner','candidate'];
const bindFields={p:[...reviewFields,'control'],l:['as','root'],s:['gain','root']};

function resolve(catalog,ref,required){
  const match=typeof ref==='string'&&/^([pls])([1-9]\d*)$/.exec(ref);
  if(!match||required&&required!==match[1])throw Error('需要当前面板的短号 '+String(ref));
  const [,kind,n]=match,list={p:catalog.parts,l:catalog.links,s:catalog.strokes}[kind];
  const item=list[Number(n)-1];
  if(!item||!catalog.active(kind,item))throw Error('当前报告中没有短号 '+ref);
  return {kind,item};
}

function partReview(catalog,part,action,review){
  const choice=catalog.choices(part).find(c=>c.id===(action.candidate??'current'));
  if(!choice||choice.sourceState!=='current')throw Error('候选依据已变更、冲突或缺失，请查看 detail 或重新测量');
  const value={...choice.value};
  if(action.as!==undefined)value.kind=action.as;
  if(action.owner!==undefined)value.owner=action.owner===null?null:resolve(catalog,action.owner,'p').item.id;
  return {op:'structure.confirm',id:part.id,value,...review};
}

function partCommands(catalog,part,action,review){
  const id=part.id;
  if(action.do==='reject')return [{op:'structure.reject',id,...review}];
  const commands=[];
  if(part.status!=='confirmed'||action.do==='confirm'||action.as||action.owner!==undefined||action.candidate)
    commands.push(partReview(catalog,part,action,review));
  if(action.do==='bind')commands.push({op:'structure.bind',id,parameter:action.parameter,control:action.control??'rigid'});
  return commands;
}

function linkCommands(catalog,link,action,review){
  const id=link.id,bind=action.do==='bind',commands=[];
  if(bind){
    if(action.as!==undefined&&!['hair','strand'].includes(action.as))throw Error('续线两端应为 hair 或 strand');
    if(link.type!=='strand-continuation'||!['owner','part'].includes(action.root))
      throw Error('续线绑定需选择 root 为 part 或 owner');
    for(const pid of [link.part,link.owner]){
      const part=catalog.byId.get(pid);
      if(!part||part.status==='rejected')throw Error('端点缺失或被否决，请先复核 '+pid);
      if(part.status==='confirmed'){
        if(!['hair','strand'].includes(part.kind))throw Error('端点已有其他归属，请先复核 '+pid);
        continue;
      }
      if(!['hair','strand'].includes(action.as??part.kind))throw Error('请先核对两端后显式指定 as 为 hair 或 strand');
      commands.push(partReview(catalog,part,action,review));
    }
  }
  if(!bind||link.status!=='confirmed')
    commands.push({op:'structure.connection',id,status:action.do==='reject'?'rejected':'confirmed',...review});
  if(bind)commands.push({op:'structure.bindConnection',id,root:action.root,parameter:action.parameter});
  return commands;
}

function strokeCommands({record,stroke},action,review){
  if(action.do!=='bind'||!['start','end'].includes(action.root))throw Error('整笔仅支持 bind，root 需为 start 或 end');
  return [{op:'structure.bindSourceStroke',id:record.id,target:stroke.target,root:action.root,
    parameter:action.parameter,gain:action.gain??1,...review}];
}

function expand(catalog,ref,action,note){
  const {item,kind}=resolve(catalog,ref);
  const extras=action.do==='bind'?['parameter','replace',...bindFields[kind]]:
    action.do==='confirm'&&kind==='p'?reviewFields:[];
  const unknown=Object.keys(action).filter(k=>!['refs','do','note',...extras].includes(k));
  if(unknown.length)throw Error('该操作不支持 '+unknown.join(','));
  if(!['confirm','reject','bind'].includes(action.do))throw Error('do 请选择 confirm、reject 或 bind');
  const review={reviewer:'agent',note:action.note??note};
  if(typeof review.note!=='string'||!review.note.trim())throw Error('请在 note 写明判断依据');
  if(action.do==='bind'){
    if(action.replace!==undefined&&typeof action.replace!=='boolean')throw Error('replace 应为布尔值');
    if(typeof action.parameter!=='string'||!action.parameter.trim())throw Error('请指定 parameter');
    const targets=kind==='p'?item.targets:kind==='s'?[item.stroke.target]:
      [item.part,item.owner].flatMap(id=>catalog.byId.get(id)?.targets??[]);
    if(action.replace!==true&&targets.some(t=>catalog.bindings.has(t)))throw Error('已有绑定，请核对后显式指定 replace:true');
  }
  if(kind==='p')return partCommands(catalog,item,action,review);
  if(kind==='l')return linkCommands(catalog,item,action,review);
  return strokeCommands(item,action,review);
}

export function reviewedActions(catalog,{actions,note}){
  if(!Array.isArray(actions)||!actions.length)throw Error('actions 请指定要处理的短号和动作');
  const used=new Set(),reviewed=new Set(),commands=[];
  for(const action of actions){
    if(!Array.isArray(action?.refs)||!action.refs.length)throw Error('每个动作都需要 refs 短号数组');
    for(const ref of action.refs){
      if(used.has(ref))throw Error('短号重复 '+ref);
      used.add(ref);
      try{
        for(const command of expand(catalog,ref,action,note)){
          if(['structure.confirm','structure.reject'].includes(command.op)){
            if(reviewed.has(command.id))throw Error('同一部件有多项复核，请拆分检查 '+command.id);
            reviewed.add(command.id);
          }
          commands.push(command);
        }
      }
      catch(error){throw new Error(ref+' '+error.message);}
    }
  }
  return {items:used.size,commands};
}
