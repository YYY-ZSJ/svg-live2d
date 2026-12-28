import {elementPath} from './mesh-shape-path.mjs';
import {at,mul,unit} from './geometry.mjs';
import {eyeMotion,eyeGeometry} from './eyelids.mjs';
import {gazeOffset} from './gaze.mjs';
import {relativeSpace} from './exposure-render.mjs';

function pathClip(svg,aperture,group){
  const ref=getComputedStyle(group).clipPath;
  if(ref==='none')return null;
  const id=ref.match(/#([^"')]+)/)?.[1],clip=id&&svg.getElementById(decodeURIComponent(id));
  const path=clip?.firstElementChild;
  if(clip?.localName!=='clipPath'||clip.childElementCount!==1||path?.localName!=='path'||
     clip.getAttribute('clipPathUnits')==='objectBoundingBox'||[clip,path].some(n=>n.hasAttribute('transform')))
    throw Error('眼部复合裁剪需要 SVG '+group.id);
  const outline=new Path2D();
  outline.addPath(new Path2D(path.getAttribute('d')),new DOMMatrix(relativeSpace(aperture,group)));
  return outline;
}

function eyeRuns(svg,root,aperture,eye){
  const role=new Map(Object.entries(eye.members).flatMap(([kind,ids])=>ids.map(id=>[id,kind])));
  const runs=[];
  function visit(group,parents){
    const style=getComputedStyle(group);
    if(style.maskImage!=='none'||style.filter!=='none'||Number(style.opacity)!==1)throw Error('眼部透明组需要 SVG '+group.id);
    const clip=pathClip(svg,aperture,group),clips=clip?[...parents,clip]:parents;
    for(const node of group.children){
      const kind=role.get(node.id);
      if(!kind){
        if(node.localName!=='g')throw Error('眼部含独立笔画 '+node.id);
        visit(node,clips);continue;
      }
      if(getComputedStyle(node).clipPath!=='none')throw Error('眼部笔画裁剪需要 SVG '+node.id);
      const last=runs.at(-1);
      if(last?.kind===kind&&last.clips===clips)last.nodes.push(node);
      else runs.push({nodes:[node],kind,clips});
      role.delete(node.id);
    }
  }
  visit(root,[]);
  if(role.size)throw Error('眼部跨越独立图层 '+eye.surface);
  return runs;
}

function drawParts(ctx,parts,gate,shape,dx,dy,grid){
  const {x,y,w,h,step}=grid,window=shape.d?new Path2D(shape.d):null;
  ctx.transform(1/step,0,0,1/step,-x/step,-y/step);
  for(const {kind,clips,tile} of parts){
    ctx.save();
    for(const clip of clips)ctx.clip(clip);
    if(kind==='iris'||kind==='light'||kind==='white'){
      if(window)ctx.clip(window);
      if(kind!=='white'&&(dx||dy)){ctx.clip(gate);ctx.translate(dx,dy);}
    }else{
      ctx.transform(...(shape[kind+'Matrix']??unit));
      if(kind==='lower')ctx.globalAlpha=shape.lowerOpacity;
    }
    ctx.drawImage(tile,x,y,w*step,h*step);
    ctx.restore();
  }
}

export async function batchEye({rig},svg,run,grid,{eye,kind},sample){
  const gaze=rig.gazes?.find(g=>g.surface===eye.surface);
  const aperture=svg.getElementById(eye.aperture),basis=relativeSpace(svg,aperture);
  const {x,y,w,h,step}=grid;
  const fromTile=mul(basis,[step,0,0,step,x,y]);
  const positions=[[0,0],[w,0],[w,h],[0,h]].map(p=>at(fromTile,p));
  const parts=kind?[{kind,clips:[],nodes:run.nodes}]:eyeRuns(svg,run.target,aperture,eye);
  const geometry=eyeGeometry(eye,aperture),motion=eyeMotion(eye,aperture,geometry),gate=new Path2D(elementPath(aperture));
  for(const part of parts){
    const tile=document.createElement('canvas');tile.width=w;tile.height=h;
    const rgba=await sample(aperture,grid,part.nodes,!kind);
    tile.getContext('2d').putImageData(new ImageData(rgba,w,h),0,0);
    part.tile=tile;
  }
  function create(){
    let shape;
    return {width:w,height:h,revision:0,
      draw(ctx){
        shape??=motion(this.blink);
        drawParts(ctx,parts,gate,shape,this.dx,this.dy,grid);
      },
      update(pose){
        const k=pose[eye.parameter],delta=gazeOffset(gaze,rig.parameters,pose);
        if(k!==this.blink||delta[0]!==this.dx||delta[1]!==this.dy){
          if(k!==this.blink)shape=null;
          this.blink=k;this.dx=delta[0];this.dy=delta[1];this.revision++;
        }
        return delta;
      }
    };
  }
  const globe=kind&&{grid,columns:geometry.columns,spacing:geometry.spacing,padding:geometry.padding,tile:parts[0].tile,gate:kind!=='white'&&gaze?gate:null};
  return {create,globe,gazeSurface:gaze?.surface,width:w,height:h,positions,uv:[[0,0],[1,0],[1,1],[0,1]],indices:[0,1,2,0,2,3]};
}
