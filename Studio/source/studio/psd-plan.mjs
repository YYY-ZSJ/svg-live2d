import {indexTree} from './document-read.mjs';

function existingLayers(svg){
  const byKey=new Map(),parents=new Map();
  function visit([,attrs,...children]){
    for(const node of children)if(Array.isArray(node)){
      const {id,'data-psd-key':key}=node[1];
      parents.set(id,attrs.id);
      if(key){
        if(byKey.has(key))throw Error('工程中存在相同的 PSD 来源编号 '+key);
        byKey.set(key,id);
      }
      visit(node);
    }
  }
  visit(svg);return {byKey,parents};
}

// Derived groups follow a remapped base layer. An explicit entry still wins.
function mappingFor(key,remap,index,byKey){
  if(Object.hasOwn(remap,key))return remap[key];
  const prefix=key.match(/^(clip-|cut-)/)?.[0];
  if(!prefix)return;
  const base=key.slice(prefix.length);
  if(!Object.hasOwn(remap,base))return;
  const oldKey=index.get(remap[base])?.[1]['data-psd-key'];
  if(oldKey)return byKey.get(prefix+oldKey);
}

function checkUniqueKeys(keys){
  const seen=new Map();
  for(const [id,key] of keys){
    if(seen.has(key))throw Error('PSD 来源编号冲突 '+key+' · '+seen.get(key)+' / '+id);
    seen.set(key,id);
  }
}

function imageCommands(model,prior,id,image){
  const uri='psd/'+id+'.png',saved=model.resources?.[uri];
  if(saved&&prior?.href!==uri)throw Error('已有其他资源占用 '+uri);
  const commands=[];
  if(!saved||saved.data!==image.data)commands.push({op:'resource-set',uri,mime:'image/png',data:image.data});
  if(prior?.href!==uri)commands.push({op:'resource-attach',id,uri});
  return commands;
}

function styleCommand(rig,id,layer){
  const rule=rig.composites?.find(c=>c.target===id),key='psd-blend-'+id;
  if(rule&&rule.id!==key)throw Error('请保留自定义部件合成 '+id);
  const {alpha=1,mode='normal',alphaMode='over'}=layer;
  const isolated=layer.children&&(!layer.passThrough||layer.children.some(c=>c.alphaMode));
  if(!isolated&&mode==='normal'&&alphaMode==='over'&&alpha===1){
    return rule?{op:'composite.remove',id:key}:null;
  }
  if(!rule&&rig.composites?.some(c=>c.id===key))throw Error('部件合成编号已被占用 '+key);
  if(rule&&rule.mode===mode&&rule.alphaMode===alphaMode&&rule.alpha===alpha)return null;
  return {op:'composite.set',value:{...rule,id:key,target:id,mode,alphaMode,alpha}};
}

export function psdPlan(model,doc,{remap={},keep=[],geometry=false,style=false,order=false}={}){
  const tree=model.source.svg,index=indexTree(tree),{byKey,parents}=existingLayers(tree);
  const nextKeys=new Map([...byKey].map(([key,id])=>[id,key]));
  const commands=[],used=new Set(),skipped=new Set(keep),applied=new Set(),report={
    added:[],changed:[],kept:[],missing:[],paths:[],textures:[],warnings:[...doc.warnings]
  };
  const root=byKey.get('psd'),size=doc.width+' '+doc.height;
  if(root&&index.get(root)[1]['data-psd-size']!==size)throw Error('PSD 画幅已改变，请先对齐原画幅');
  if(!root){
    if(index.has('psd'))throw Error('已有同名对象 psd，请先改名');
    commands.push({op:'create',tag:'g',id:'psd',attrs:{'data-psd-key':'psd','data-psd-size':size,'data-layer-name':'PSD'}});
  }
  function attach(layer,parent){
    const key=layer.id,mapped=mappingFor(key,remap,index,byKey),id=mapped??byKey.get(key)??key;
    const prior=index.get(id)?.[1],tag=layer.image?'image':layer.shape?'path':'g',label=id+' · '+layer.name;
    if(mapped!=null&&!prior)throw Error('找不到映射目标 '+id);
    if(Object.hasOwn(remap,key))applied.add(key);
    if(used.has(id)||id==='psd'||(prior&&!prior['data-psd-key']))throw Error('PSD 目标冲突 '+id);
    used.add(id);
    if(prior&&skipped.has(id)){
      report.kept.push(label);
      for(const child of indexTree(index.get(id)).keys())used.add(child);
      return id;
    }
    if(prior&&mapped==null&&prior['data-psd-key']!==key)throw Error('PSD 旧编号重新出现，请指定映射或保留 '+id);
    nextKeys.set(id,key);
    if(prior&&index.get(id)[0]!==tag)throw Error('图层类型变化，请保留旧层或调整原稿 '+id);
    if(prior&&parents.get(id)!==parent)throw Error('父组变化，请保留旧层或对齐父组 '+id);
    const attrs={'data-psd-key':key,'data-layer-name':layer.name};
    if(layer.image){
      report.textures.push(id);
      const {x,y,width,height}=layer.image;
      const box={x:String(x),y:String(y),width:String(width),height:String(height)};
      if(!prior||geometry)Object.assign(attrs,box,{preserveAspectRatio:'none'});
      else if(Object.keys(box).some(k=>box[k]!==prior[k]))report.warnings.push(label+' · 已按原绑定范围放置');
    }
    if(layer.shape){
      report.paths.push(id);
      const {d,fill}=layer.shape;
      attrs.fill=fill;
      if(!prior||geometry)Object.assign(attrs,layer.shape);
      else if(d!==prior.d)report.warnings.push(label+' · 保留了工程里的轮廓');
    }
    if(!prior||style)attrs.display=layer.hidden?'none':null;
    const start=commands.length;
    if(!prior)commands.push({op:'create',id,tag,attrs,parent});
    else for(const [name,value] of Object.entries(attrs)){
      if((prior[name]??null)!==value)commands.push({op:'attr',id,name,value});
    }
    if(layer.image)commands.push(...imageCommands(model,prior,id,layer.image));
    if(!prior||style){
      const change=styleCommand(model.rig,id,layer);
      if(change)commands.push(change);
    }
    if(!prior)report.added.push(label);
    else if(commands.length!==start||prior['data-psd-key']!==key)report.changed.push(label);
    if(layer.children)branch(id,layer.children);
    return id;
  }
  function branch(parent,layers){
    const ids=layers.map(layer=>attach(layer,parent));
    if(!index.has(parent)||!ids.length)return;
    const existing=index.get(parent).slice(2).filter(Array.isArray).map(n=>n[1].id);
    const current=[...existing,...ids.filter(id=>!index.has(id))];
    if(current.join('\n')===ids.join('\n'))return;
    if(!order||current.length!==ids.length){
      report.warnings.push(parent+' · 保留工程中的层序，新层置顶');return;
    }
    for(const id of ids)commands.push({op:'reorder',id});
    report.changed.push(parent+' · 层序');
  }
  branch(root??'psd',doc.layers);
  checkUniqueKeys(nextKeys);
  for(const key of Object.keys(remap))if(!applied.has(key))throw Error('新稿里没有对应的 PSD 编号 '+key);
  for(const id of skipped)if(!index.get(id)?.[1]['data-psd-key']||id===root)throw Error('工程中没有可保留的 PSD 层 '+id);
  for(const [key,id] of byKey)if(key!=='psd'&&!used.has(id))report.missing.push(id);
  return {report,command:{op:'batch',commands,expectRevision:model.revision}};
}
