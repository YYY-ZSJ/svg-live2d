import {outlineGradient,outlineBox} from './batch-gradient.mjs';
import {pathStyle} from './vector-layout-geometry.mjs';
import {outlineControls} from './outline-forms.mjs';
import {relativeSpace} from './exposure-render.mjs';

const effects=['clip-path','mask-image','filter','marker-start','marker-mid','marker-end'];

function brush(svg,node){
  const css=getComputedStyle(node),{fill,stroke,fillRule}=css;
  const filled=fill!=='none',stroked=stroke!=='none',alpha=Number(css.opacity);
  const width=Number.parseFloat(css.strokeWidth),join=css.strokeLinejoin,limit=Number(css.strokeMiterlimit);
  const unsupported=effects.some(name=>css.getPropertyValue(name)!=='none')||
    /context-/.test(fill+stroke)||css.mixBlendMode!=='normal'||css.visibility!=='visible'||
    css.display==='none'||node.style.getPropertyValue('d')||filled&&stroked&&
    (alpha<1||css.paintOrder!=='normal'&&!css.paintOrder.startsWith('fill'))||stroked&&(css.strokeDasharray!=='none'||css.vectorEffect!=='none'||
    !css.strokeWidth.endsWith('px')||!['round','miter','bevel'].includes(join));
  if(unsupported)throw Error('动态轮廓含特殊笔触、裁剪或合成，请使用 SVG '+node.id);
  const fillAlpha=alpha*Number(css.fillOpacity),strokeAlpha=alpha*Number(css.strokeOpacity);
  const cap=css.strokeLinecap;
  const ink=outlineGradient(svg,fill,node.id),line=outlineGradient(svg,stroke,node.id);
  return {
    variableBox:ink?.relative||line?.relative,
    pad:stroked?width/2*Math.max(Math.SQRT2,join==='miter'?limit:1):0,
    paint(ctx,path,box){
      if(filled){ctx.fillStyle=ink?.create(ctx,box)??fill;ctx.globalAlpha=fillAlpha;ctx.fill(path,fillRule);}
      if(stroked&&width>0){
        ctx.strokeStyle=line?.create(ctx,box)??stroke;ctx.globalAlpha=strokeAlpha;
        ctx.lineWidth=width;ctx.lineJoin=join;ctx.lineCap=cap;ctx.miterLimit=limit;ctx.stroke(path);
      }
    }
  };
}

// The displacement of a Bézier point is a convex combination of control
// displacements. Each form interpolates the same way. Different forms add.
export function outlineReach(forms,stroke){
  const sides=[stroke,stroke,stroke,stroke];
  let pad=stroke;
  for(const form of forms){
    let l=0,t=0,r=0,b=0;
    for(const {value} of form.keys)for(const [x,y] of value.offsets){
      l=Math.max(l,-x);t=Math.max(t,-y);r=Math.max(r,x);b=Math.max(b,y);
    }
    sides[0]+=l;sides[1]+=t;sides[2]+=r;sides[3]+=b;
    pad+=Math.max(l,t,r,b);
  }
  return {pad,sides};
}

export function outlineLayers(svg,rig){
  const layers=new Map();
  if(!rig.outlines?.length)return layers;
  if([...svg.querySelectorAll('style')].some(s=>pathStyle.test(s.textContent)))
    throw Error('动态轮廓与 CSS 几何或动画需使用 SVG');
  for(const form of rig.outlines){
    const node=svg.getElementById(form.target);
    if(!layers.has(node)){
      for(let p=node;p&&p!==svg;p=p.parentElement){
        const css=getComputedStyle(p);
        if(css.transform!=='none'&&['fill-box','stroke-box'].includes(css.transformBox))
          throw Error('动态轮廓变换依赖实时包围框，请使用 SVG '+form.target);
      }
      layers.set(node,[]);
    }
    layers.get(node).push(form);
  }
  for(const ref of svg.querySelectorAll('use,textPath,mpath')){
    const href=ref.href?.baseVal;
    if(!href?.startsWith('#'))continue;
    const target=svg.getElementById(decodeURIComponent(href.slice(1)));
    for(const node of layers.keys())if(target?.contains(node))throw Error('动态轮廓被其他图层复用，请使用 SVG '+node.id);
  }
  return layers;
}

function curvePath(segments){
  const path=new Path2D();
  for(const {type,end,c1,c2,q} of segments){
    if(type==='M')path.moveTo(...end);
    else if(type==='Z')path.closePath();
    else if(c1)path.bezierCurveTo(...c1,...c2,...end);
    else if(q)path.quadraticCurveTo(...q,...end);
    else path.lineTo(...end);
  }
  return path;
}

function sameControls(controls,previous){
  let same=true,i=0;
  for(const {value} of controls)for(const n of value){
    if(!Number.isFinite(n))throw Error('路径坐标超出可表示范围');
    if(n!==previous[i]){same=false;previous[i]=n;}
    i++;
  }
  return same;
}

export function outlineTile(svg,node,forms,sample){
  const d=node.getAttribute('d'),style=brush(svg,node);
  if(/[Aa]/.test(d))throw Error('圆弧动态轮廓请使用 SVG '+node.id);
  const {pad,sides}=outlineReach(forms,style.pad),full=sample(pad);
  const {apply,segments,controls}=outlineControls(d,forms),basis=relativeSpace(svg,node);
  const rest=new Path2D(d),restBox=style.variableBox&&outlineBox(segments);
  const axes=[...new Set(forms.flatMap(f=>f.axes.map(a=>a.parameter)))];
  function paint(ctx,{x,y,step},path,box){
    ctx.scale(1/step,1/step);ctx.translate(-x,-y);ctx.transform(...basis);
    style.paint(ctx,path,box);
  }
  function actor(grid){
    const previous=new Array(axes.length);
    const last=new Float64Array(2*controls.length).fill(NaN);
    let path,box;
    return {width:grid.w,height:grid.h,revision:0,
      update(pose){
        let dirty=!path;
        for(let i=0;i<axes.length;i++){
          const value=pose[axes[i]];
          if(value!==previous[i]){dirty=true;previous[i]=value;}
        }
        if(!dirty)return;
        const moved=apply(pose);
        if(sameControls(controls,last))return;
        path=moved?curvePath(segments):rest;
        if(style.variableBox)box=moved?outlineBox(segments):restBox;
        this.revision++;
      },
      draw(ctx){paint(ctx,grid,path,box);}
    };
  }
  function fixed(){
    const canvas=document.createElement('canvas');
    canvas.width=full.w;canvas.height=full.h;
    paint(canvas.getContext('2d'),full,rest,restBox);
    return canvas;
  }
  return {full,pad,d,basis,actor,fixed,variableBox:style.variableBox,tight:()=>sample(sides)};
}
