/** Instruments a temporary read-only rendering of the rest SVG. Nothing is written to the project. */
() => {
  const svg=document.documentElement, ns=svg.namespaceURI;
  const shapes=[...svg.querySelectorAll('path,rect,circle,ellipse,polygon,polyline,line,use,text,image')]
    .filter(el=>el.id&&!el.closest('defs,mask,clipPath,pattern,marker,symbol'));
  const paint=shapes.map(el=>{
    const s=getComputedStyle(el);
    return {fill:s.fill,stroke:s.stroke,filter:s.filter};
  });
  const defs=document.createElementNS(ns,'defs');
  const urls=[],colors=[];
  for(let bits=0;bits<8;bits++){
    const filter=document.createElementNS(ns,'filter'),flood=document.createElementNS(ns,'feFlood');
    const composite=document.createElementNS(ns,'feComposite');
    let id='studio-native-contribution-'+bits;
    while(document.getElementById(id))id+='-';
    filter.id=id;filter.setAttribute('color-interpolation-filters','sRGB');
    // Percentages use the local SVG viewport, including for zero-height stroked paths.
    filter.setAttribute('filterUnits','userSpaceOnUse');
    for(const [key,val] of Object.entries({x:'-100%',y:'-100%',width:'300%',height:'300%'}))filter.setAttribute(key,val);
    const color=[bits&1?255:0,bits&2?255:0,bits&4?255:0];
    flood.setAttribute('flood-color','rgb('+color.join(',')+')');
    composite.setAttribute('in2','SourceGraphic');composite.setAttribute('operator','in');
    filter.append(flood,composite);defs.append(filter);colors.push(color);urls.push('url(#'+id+')');
  }
  svg.append(defs);
  const ctx=document.createElementNS('http://www.w3.org/1999/xhtml','canvas').getContext('2d',{willReadFrequently:true});
  const alphas=new Map();
  function alpha(color){
    if(!alphas.has(color)){
      ctx.clearRect(0,0,1,1);ctx.fillStyle=color;ctx.fillRect(0,0,1,1);
      alphas.set(color,ctx.getImageData(0,0,1,1).data[3]/255);
    }
    return alphas.get(color);
  }
  const referenced=[...svg.querySelectorAll('use')].map(u=>u.href?.baseVal)
    .filter(s=>s?.startsWith('#')).map(s=>document.getElementById(s.slice(1))).filter(Boolean);
  function unsupported(el){
    for(let p=el;p&&p!==svg.parentElement;p=p.parentElement){
      const s=getComputedStyle(p);
      if(s.mixBlendMode!=='normal')return 'mix-blend-mode';
      if(s.filter!=='none')return 'source-filter';
      if(['markerStart','markerMid','markerEnd'].some(k=>s[k]&&s[k]!=='none'))return 'marker-instance';
    }
    if(referenced.some(ref=>ref.contains(el)))return 'shared-use-source';
    return null;
  }
  const items=shapes.map((el,i)=>{
    const {fill,stroke,filter}=paint[i],reason=unsupported(el),style=el.style;
    const baseDisplay=[style.getPropertyValue('display'),style.getPropertyPriority('display')];
    const code=(((i+1)*2654435761)>>>0)&0xffffff;
    const solid=!['image','use','text'].includes(el.localName)&&![fill,stroke].some(v=>v.includes('url('))&&filter==='none';
    const paints=solid?[['fill',fill],['stroke',stroke]].filter(([,v])=>v!=='none').map(([k,v])=>[k,alpha(v)]):[];
    const update=solid?bits=>{
      for(const [key,a] of paints)style.setProperty(key,'rgba('+colors[bits].join(',')+','+a+')','important');
    }:bits=>style.setProperty('filter',(filter==='none'?'':filter+' ')+urls[bits],'important');
    return {el,code,id:el.id,reason,update,solid,baseDisplay};
  });
  svg.style.setProperty('background','black','important');
  const byId=new Map(items.map(a=>[a.id,a]));
  let hidden=[];
  function tint(id,bits){
    const a=byId.get(id);
    if(!a||a.reason)throw Error('绘片无法单独着色');
    if(a.solid){a.update(bits);return;}
    if(!a.localFilter){
      // These filter bounds live in the path's user coordinates. The SVG viewport can be
      // thousands of local units away after the author's nested translations or rotations.
      const box=svg.getBoundingClientRect(),toLocal=a.el.getScreenCTM().inverse();
      const corners=[box.left,box.right].flatMap(x=>[box.top,box.bottom].map(y=>new DOMPoint(x,y).matrixTransform(toLocal)));
      const xs=corners.map(p=>p.x),ys=corners.map(p=>p.y),x=Math.min(...xs),y=Math.min(...ys);
      const filter=defs.firstElementChild.cloneNode(true);
      filter.id+='-local-'+a.code;while(document.getElementById(filter.id))filter.id+='-';
      for(const [key,n] of Object.entries({x,y,width:Math.max(...xs)-x,height:Math.max(...ys)-y}))filter.setAttribute(key,n);
      defs.append(filter);a.localFilter=filter;
      a.el.style.setProperty('filter','url(#'+filter.id+')','important');
    }
    a.localFilter.firstElementChild.setAttribute('flood-color','rgb('+colors[bits].join(',')+')');
  }
  window.nativePaint={
    tint,
    plane(shift){for(const a of items)a.update((a.code>>>shift)&7);},
    contributors(groups){
      const map=new Map();
      groups.forEach((group,i)=>{for(const id of (Array.isArray(group)?group:[group]))map.set(id,1<<i);});
      for(const a of items)a.update(map.get(a.id)??0);
    },
    hide(id){
      for(const item of hidden){
        const [v,p]=item.baseDisplay;
        if(v)item.el.style.setProperty('display',v,p);else item.el.style.removeProperty('display');
      }
      hidden=(Array.isArray(id)?id:id?[id]:[]).map(k=>byId.get(k)).filter(Boolean);
      for(const item of hidden)item.el.style.setProperty('display','none','important');
    }
  };
  return items.map(({id,code,reason})=>({id,code,reason}));
}
