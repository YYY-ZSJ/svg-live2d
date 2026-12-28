import {tintTargets} from './slot-tint.mjs';

const drawables=new Set(['g','svg','a','switch','path','rect','circle','ellipse','line','polyline','polygon','text','use','image']);

export const drawable=node=>drawables.has(node.localName);

export function screen(node){
  const m=node.getScreenCTM();
  if(!m)throw Error('找不到绘图对象的变换 '+node.id);
  return [m.a,m.b,m.c,m.d,m.e,m.f];
}

export function projectionTargets(rig){
  const ids=new Set(rig.bone?.members);
  for(const s of rig.surfaces??[])for(const id of s.targets)ids.add(id);
  for(const s of rig.strands??[])ids.add(s.target);
  for(const s of rig.physics??[])ids.add(s.target);
  return ids;
}

export function targetsFor(rig,projected=projectionTargets(rig)){
  const ids=new Set(projected);
  for(const type of ['skins','forms','curves','meshLinks','materials']){
    for(const record of rig[type]??[])ids.add(record.target);
  }
  for(const group of [rig.deformers,rig.orders]){
    for(const s of group??[])for(const id of s.targets)ids.add(id);
  }
  for(const ink of rig.inkBindings??[])ids.add(ink.piece??ink.target);
  for(const s of rig.slots??[])for(const id of Object.values(s.choices))ids.add(id);
  return ids;
}

export function drawingTargets(model,projected){
  const {rig,animation}=model,targets=targetsFor(rig,projected),colors=tintTargets(model);
  const twoTone=colors.size>0,rgb=new Set(colors);
  for(const owner of [rig,animation,...animation.clips??[]])for(const m of owner.materials??[]){
    colors.add(m.target);
    if(m.keys.some(k=>k.multiply||k.add))rgb.add(m.target);
  }
  for(const id of colors)targets.add(id);
  for(const eye of rig.eyes??[])targets.add(eye.surface);
  return {targets,colors,twoTone,rgb};
}

export function drawingGroups(svg,node){
  const ids=[];
  for(;node&&node!==svg;node=node.parentElement)if(node.id)ids.push(node.id);
  return ids;
}

// Keep consecutive painted siblings together, splitting at every animated subtree.
// Never flatten static artwork from opposite sides of a moving part into a single texture.
export function drawRuns(svg,targets,extra=[]){
  const branch=new Set(),runs=[],nodes=new Set(extra);
  for(const id of targets)nodes.add(svg.getElementById(id));
  for(const node of nodes){
    for(let p=node?.parentElement;p&&p!==svg;p=p.parentElement)branch.add(p);
  }
  function visit(container,owner){
    let run;
    for(const child of container.children){
      if(!drawable(child))continue;
      const split=nodes.has(child)||container===svg&&child.localName==='g';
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

export function cropTexture(canvas,points,padding=0){
  const {width:w,height:h}=canvas,ctx=canvas.getContext('2d');
  const pixels=ctx.getImageData(0,0,w,h).data;
  let l=w,r=0,t=h,b=0;
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
    if(!pixels[4*(y*w+x)+3])continue;
    l=Math.min(l,x);r=Math.max(r,x+1);t=Math.min(t,y);b=Math.max(b,y+1);
  }
  if(r<=l)return null;
  const ink=[l,t,r,b];
  // A cage may extend past the frame. Keep the original coordinates and pad with transparent texels.
  for(const [x,y] of points){
    l=Math.min(l,Math.floor(x));r=Math.max(r,Math.ceil(x));
    t=Math.min(t,Math.floor(y));b=Math.max(b,Math.ceil(y));
  }
  l-=padding;r+=padding;t-=padding;b+=padding;
  const width=r-l,height=b-t;
  if(![width,height].every(n=>Number.isSafeInteger(n)&&n>0&&n<=16384)||width*height>67108864)
    throw Error('包含画幅外控制点的网格贴图过大，请检查网格边界或使用逐帧版');
  const tile=document.createElement('canvas');
  tile.width=r-l;tile.height=b-t;
  tile.getContext('2d').drawImage(canvas,-l,-t);
  return {tile,width,height,left:l-w/2,top:h/2-t,ink:[ink[0]-l,ink[1]-t,ink[2]-l,ink[3]-t]};
}
