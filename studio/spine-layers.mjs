import {at} from './geometry.mjs';
import {importDrawing} from './svg-dom.mjs';
import {openExportFrame,pngBlob} from './export-frame.mjs';
import {drawVisibility} from './skin-appearance.mjs';

const drawables=new Set(['g','svg','a','switch','path','rect','circle','ellipse','line','polyline','polygon','text','use','image']);

export function screen(node){
  const m=node.getScreenCTM();
  if(!m)throw Error('找不到绘图对象的变换 '+node.id);
  return [m.a,m.b,m.c,m.d,m.e,m.f];
}

function targetsFor(rig){
  const ids=new Set(rig.bone?.members);
  for(const type of ['skins','forms','curves','strands','meshLinks','materials']){
    for(const record of rig[type]??[])ids.add(record.target);
  }
  for(const group of [rig.surfaces,rig.deformers,rig.orders]){
    for(const s of group??[])for(const id of s.targets)ids.add(id);
  }
  for(const ink of rig.inkBindings??[])ids.add(ink.piece??ink.target);
  for(const s of rig.slots??[])for(const id of Object.values(s.choices))ids.add(id);
  return ids;
}

// Keep consecutive painted siblings together, splitting at every animated subtree.
// Never flatten static artwork from opposite sides of a moving part into a single texture.
function drawRuns(svg,targets){
  const branch=new Set(),runs=[];
  for(const id of targets){
    for(let p=svg.getElementById(id)?.parentElement;p&&p!==svg;p=p.parentElement)branch.add(p);
  }
  function visit(container,owner){
    let run;
    for(const child of container.children){
      if(!drawables.has(child.localName))continue;
      const split=targets.has(child.id)||container===svg&&child.localName==='g';
      const target=split?child:owner;
      if(branch.has(child)){
        visit(child,target);
        run=null;
      }else if(split){
        runs.push({target,nodes:[child]});
        run=null;
      }else{
        if(!run){run={target,nodes:[]};runs.push(run);}
        run.nodes.push(child);
      }
    }
  }
  visit(svg,svg);
  return runs;
}

function mountSource(host,model){
  const svg=importDrawing(host,model.source.svg,model.view,model.resources);
  return {svg,frame:svg,draw(){}};
}

function cropTexture(canvas,points){
  const {width:w,height:h}=canvas,ctx=canvas.getContext('2d');
  const pixels=ctx.getImageData(0,0,w,h).data;
  let l=w,r=0,t=h,b=0;
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
    if(!pixels[4*(y*w+x)+3])continue;
    l=Math.min(l,x);r=Math.max(r,x+1);t=Math.min(t,y);b=Math.max(b,y+1);
  }
  if(r<=l)return null;
  for(const [x,y] of points){
    l=Math.min(l,Math.max(0,Math.floor(x)));r=Math.max(r,Math.min(w,Math.ceil(x)));
    t=Math.min(t,Math.max(0,Math.floor(y)));b=Math.max(b,Math.min(h,Math.ceil(y)));
  }
  const tile=document.createElement('canvas');
  tile.width=r-l;tile.height=b-t;
  tile.getContext('2d').drawImage(canvas,-l,-t);
  return {tile,width:r-l,height:b-t,left:l-w/2,top:h/2-t};
}

function prepareRuns(svg,rig){
  const runs=drawRuns(svg,targetsFor(rig));
  for(const slot of rig.slots??[])for(const id of Object.values(slot.choices)){
    drawVisibility(svg.getElementById(id))(1,true,true);
  }
  for(const run of runs){
    run.matrix=screen(run.target);
    run.opacity=Number(getComputedStyle(run.target).opacity);
    run.show=run.nodes.map(drawVisibility);
  }
  for(const run of runs)for(const show of run.show)show(1,false);
  return runs;
}

export async function paintParts(model,options,stage,zip,warnings,meshes){
  const raw=await openExportFrame(model,{...options,readPixels:true},undefined,stage,mountSource);
  const {svg}=raw,parts=[];
  try{
    const runs=prepareRuns(svg,model.rig);
    const skins=new Map((model.rig.skins??[]).map(s=>[s.target,s]));
    for(const {target,nodes,matrix,opacity,show} of runs){
      if(options.signal?.aborted)throw Error('导出已取消');
      for(const toggle of show)toggle(1,true);
      const id=target===svg?null:target.id||null,map=meshes[id]?.surfaceMap;
      let skin=skins.get(id);
      if(map&&!skin?.mesh)skin={...skin,mesh:{vertices:map.source,triangles:map.triangles}};
      const vertices=(skin?.mesh?.vertices??[]).map(v=>at(matrix,v));
      const crop=cropTexture(await raw.pixels(),vertices);
      for(const toggle of show)toggle(1,false);
      if(!crop){warnings.add((id??'背景')+' 在原画裁切区域内没有可见像素');continue;}
      const {tile,...bounds}=crop,name='part-'+String(parts.length+1).padStart(4,'0');
      const region={name,...bounds};
      await zip.add('images/'+name+'.png',await pngBlob(tile));
      parts.push({id,matrix,opacity,skin,region,vertices,objects:nodes.map(el=>el.id).filter(Boolean)});
    }
    return parts;
  }finally{raw.close();}
}
