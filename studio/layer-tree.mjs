const pageSize=80;

export function indexLayers(root) {
  const rows=[],byId=new Map(),byPath=new Map();
  function visit(node,parent,path,depth) {
    const {id,'inkscape:label':name}=node[1];
    const row={id:id??null,tag:node[0],label:name??node[1]['data-layer-name']??id??node[0],parent:parent?.path??null,path,depth,children:[]};
    rows.push(row);byPath.set(path,row);if(id)byId.set(id,row);
    for(let i=2;i<node.length;i++)if(Array.isArray(node[i]))row.children.push(visit(node[i],row,path+'/'+i,depth+1));
    return row;
  }
  const tree=visit(root,null,'',0);
  return {tree,rows,byId,byPath};
}

export function queryLayers(index,{term='',parent,offset=0,limit=pageSize}={}) {
  if(!Number.isSafeInteger(offset)||offset<0||!Number.isSafeInteger(limit)||limit<=0||typeof term!=='string')throw Error('图层查询范围无效');
  const root=parent===undefined?index.tree:index.byId.get(parent)??index.byPath.get(parent);
  if(!root)throw Error('图层父节点不存在');
  const pattern=term.trim().toLowerCase();
  const candidates=pattern?index.rows.filter(n=>(!root.path||n.path.startsWith(root.path+'/'))&&[n.id,n.label,n.tag].some(s=>s?.toLowerCase().includes(pattern))):root.children;
  return {total:candidates.length,offset,rows:candidates.slice(offset,offset+limit).map(({children,...r})=>({...r,childCount:children.length}))};
}

export function layerBrowser({list,count,search,model,selection,pick,onError}) {
  let source,revision,index,parent='',offset=0;
  function catalog() {
    const m=model();
    if(source!==m.source.svg||revision!==m.revision){
      if(source!==m.source.svg){parent='';offset=0;}
      index=indexLayers(m.source.svg);source=m.source.svg;revision=m.revision;
      if(!index.byPath.has(parent))parent='';
    }
    return index;
  }
  function navigate(path){
    search.value='';parent=path;offset=0;refresh();
  }
  function button(label,action,title){
    const b=document.createElement('button');b.textContent=label;
    b.setAttribute('aria-label',title??label);if(title)b.title=title;
    b.onclick=e=>Promise.resolve().then(()=>action(e)).catch(e=>onError(e.message));return b;
  }
  function refresh(){
    const ix=catalog(),scope=ix.byPath.get(parent)??ix.tree,term=search.value.trim();
    let result=queryLayers(ix,{term,parent:term?undefined:scope.path,offset});
    if(result.total&&offset>=result.total){offset=Math.floor((result.total-1)/pageSize)*pageSize;result=queryLayers(ix,{term,parent:term?undefined:scope.path,offset});}
    const chosen=selection(),fragment=document.createDocumentFragment();
    if(!term&&scope.parent!==null)fragment.append(button('‹ '+scope.label,()=>navigate(scope.parent),'返回上一级图层'));
    for(const r of result.rows){
      const line=document.createElement('div');line.className='layer-row';
      const label=button(r.label,e=>r.id?pick(r.id,e.shiftKey||e.ctrlKey||e.metaKey):navigate(r.path),r.id??r.tag);
      if(r.id)label.dataset.sourceId=r.id;
      if(chosen.includes(r.id)){label.classList.add('active');label.setAttribute('aria-pressed','true');}
      if(!r.id&&!r.childCount)label.disabled=true;
      line.append(label);
      if(r.childCount)line.append(button('›',()=>navigate(r.path),'展开 '+r.label+'（'+r.childCount+' 项）'));
      fragment.append(line);
    }
    if(offset>0)fragment.append(button('上一页',()=>{offset-=pageSize;refresh();}));
    if(offset+pageSize<result.total)fragment.append(button('下一页',()=>{offset+=pageSize;refresh();}));
    if(!result.total){const empty=document.createElement('small');empty.textContent=term?'没有匹配的图层':model().source.svg.length===2?'导入 SVG 后，图层会显示在这里。':'此层没有子项';fragment.append(empty);}
    count.textContent=result.total?(offset+1)+'–'+Math.min(offset+pageSize,result.total)+' / '+result.total:'0 项';
    list.replaceChildren(fragment);
  }
  search.oninput=()=>{offset=0;refresh();};
  function reveal(id){
    const ix=catalog(),row=ix.byId.get(id);if(!row||row.parent===null)return false;
    search.value='';parent=row.parent;
    const place=ix.byPath.get(parent).children.indexOf(row);
    offset=Math.floor(place/pageSize)*pageSize;refresh();
    [...list.querySelectorAll('button')].find(b=>b.dataset.sourceId===id)?.scrollIntoView({block:'nearest'});
    return true;
  }
  return {refresh,reveal,query:options=>queryLayers(catalog(),options)};
}

export function mountLayerDrawer(layerPane){
  const narrow=matchMedia('(max-width:760px)');
  function positionLayers(){
    if(narrow.matches)layerPane.popover='auto';
    else layerPane.removeAttribute('popover');
  }
  positionLayers();narrow.addEventListener('change',positionLayers);
  layerPane.addEventListener('click',e=>{
    if(e.target.closest('[data-source-id]')&&layerPane.matches(':popover-open'))layerPane.hidePopover();
  });
}
