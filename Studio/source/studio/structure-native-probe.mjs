/** Instruments a temporary read-only rendering of the rest SVG. Nothing is written to the project. */
export function nativeProbe(svg) {
  const document=svg.ownerDocument,ns=svg.namespaceURI;
  const shapes=[...svg.querySelectorAll('path,rect,circle,ellipse,polygon,polyline,line,use,text,image')]
    .filter(el=>el.id&&!el.closest('defs,mask,clipPath,pattern,marker,symbol'));
  const paint=shapes.map(el=>{
    const s=getComputedStyle(el);
    return {fill:s.fill,stroke:s.stroke,filter:s.filter};
  });
  const defs=document.createElementNS(ns,'defs');
  const colors=Array.from({length:8},(_,bits)=>[bits&1?255:0,bits&2?255:0,bits&4?255:0]);
  const screen=svg.getBoundingClientRect();
  svg.append(defs);
  function filterTint(el,originalFilter,code){
    let flood;
    return bits=>{
      if(!flood){
        const ctm=el.getScreenCTM();
        if(!ctm)return;
        const inverse=ctm.inverse();
        const corners=[screen.left,screen.right].flatMap(x=>[screen.top,screen.bottom].map(y=>new DOMPoint(x,y).matrixTransform(inverse)));
        const xs=corners.map(p=>p.x),ys=corners.map(p=>p.y);
        const x=Math.min(...xs),y=Math.min(...ys),width=Math.max(...xs)-x,height=Math.max(...ys)-y;
        if(![x,y,width,height].every(Number.isFinite)||width<=0||height<=0)return;
        // The filter is attached to this source paint. Its region must be in the paint's local user space.
        const filter=document.createElementNS(ns,'filter'),composite=document.createElementNS(ns,'feComposite');
        filter.id='studio-native-contribution-'+code;while(svg.getElementById(filter.id))filter.id+='-';
        for(const [k,v] of Object.entries({filterUnits:'userSpaceOnUse','color-interpolation-filters':'sRGB',x,y,width,height}))filter.setAttribute(k,v);
        flood=document.createElementNS(ns,'feFlood');
        composite.setAttribute('in2','SourceGraphic');composite.setAttribute('operator','in');
        filter.append(flood,composite);defs.append(filter);
        el.style.setProperty('filter',(originalFilter==='none'?'':originalFilter+' ')+'url(#'+filter.id+')','important');
      }
      flood.setAttribute('flood-color','rgb('+colors[bits].join(',')+')');
    };
  }
  const ctx=document.createElementNS('http://www.w3.org/1999/xhtml','canvas').getContext('2d',{willReadFrequently:true});
  const alphas=new Map();
  function alpha(color){
    if(!alphas.has(color)){
      ctx.clearRect(0,0,1,1);ctx.fillStyle=color;ctx.fillRect(0,0,1,1);
      alphas.set(color,ctx.getImageData(0,0,1,1).data[3]/255);
    }
    return alphas.get(color);
  }
  const palettes=new Map();
  const pageUrl=new URL(document.URL);
  pageUrl.hash='';
  function localReference(ref){
    if(!ref)return null;
    try{
      const url=new URL(ref,ref.startsWith('#')?pageUrl:document.baseURI),id=decodeURIComponent(url.hash.slice(1));
      url.hash='';
      return id&&url.href===pageUrl.href?svg.getElementById(id):null;
    }catch{return null;}
  }
  function gradientStops(source){
    const seen=new Set();
    for(let g=source;g&&!seen.has(g);g=localReference(g.href?.baseVal)){
      seen.add(g);
      const stops=Array.from(g.children).filter(el=>el.localName==='stop');
      if(stops.length)return stops.map(el=>{
        const style=getComputedStyle(el);
        return {offset:el.offset.baseVal,alpha:alpha(style.stopColor),opacity:style.stopOpacity};
      });
    }
    return [];
  }
  function gradientPalette(source){
    if(!['linearGradient','radialGradient'].includes(source?.localName))return null;
    const stops=gradientStops(source),variants=new Map();
    if(!stops.length)return null;
    return bits=>{
      if(variants.has(bits))return variants.get(bits);
      // Keep the author's coordinate system, stops, transparency and vector edges.
      const g=document.createElementNS(ns,source.localName);
      g.id='studio-id-gradient-'+source.id+'-'+bits;
      while(svg.getElementById(g.id))g.id+='-';
      g.setAttribute('href','#'+source.id);
      for(const {offset,alpha,opacity} of stops){
        const stop=document.createElementNS(ns,'stop');stop.setAttribute('offset',offset);
        stop.style.setProperty('stop-color','rgba('+colors[bits].join(',')+','+alpha+')','important');
        stop.style.setProperty('stop-opacity',opacity,'important');g.append(stop);
      }
      defs.append(g);
      const ref='url("#'+CSS.escape(g.id)+'")';variants.set(bits,ref);
      return ref;
    };
  }
  function paintPalette(value){
    if(palettes.has(value))return palettes.get(value);
    const url=value.match(/^url\((?:"([^"]*)"|'([^']*)'|([^)]+))\)/);
    let palette;
    if(url)palette=gradientPalette(localReference(url[1]??url[2]??url[3]));
    else{
      const opacity=alpha(value);
      palette=bits=>'rgba('+colors[bits].join(',')+','+opacity+')';
    }
    palettes.set(value,palette);return palette;
  }
  const referenced=[...svg.querySelectorAll('use')].map(u=>u.href?.baseVal)
    .filter(s=>s?.startsWith('#')).map(s=>svg.getElementById(s.slice(1))).filter(Boolean);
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
    const direct=!['image','use','text'].includes(el.localName)&&filter==='none';
    const paints=direct?[['fill',fill],['stroke',stroke]].filter(([,v])=>v!=='none').map(([k,v])=>[k,paintPalette(v)]):[];
    const update=direct&&paints.every(([,palette])=>palette)?bits=>{
      for(const [key,palette] of paints)style.setProperty(key,palette(bits),'important');
    }:filterTint(el,filter,code);
    return {el,code,id:el.id,reason,update,baseDisplay};
  });
  svg.style.setProperty('background','black','important');
  const byId=new Map(items.map(a=>[a.id,a]));
  let hidden=[];
  function tint(id,bits){
    const a=byId.get(id);
    if(!a||a.reason)throw Error('绘片无法单独着色');
    a.update(bits);
  }
  const tools={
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
  return {tools,entries:items.map(({id,code,reason})=>({id,code,reason}))};
}
