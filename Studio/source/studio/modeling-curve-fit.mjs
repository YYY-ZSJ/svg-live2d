import {sourceSpaces} from './binding-anchors.mjs';
import {nodePath} from './change-data.mjs';
import {contourEdges} from './eye-fit.mjs';
import {at,invert,mul} from './geometry.mjs';
import {arcTable,makeCurveRig} from './skin-curve.mjs';
import {signedArea} from './keyforms.mjs';
import {parseTransform} from './vector-transform.mjs';
import {userLength} from './vector-layout-geometry.mjs';

const pair=p=>Array.isArray(p)&&p.length===2&&p.every(Number.isFinite);
const dot=(a,b)=>a[0]*b[0]+a[1]*b[1];
const minus=(a,b)=>[a[0]-b[0],a[1]-b[1]];
const scaleOf=m=>Math.sqrt(Math.max(m[0]*m[0]+m[1]*m[1],m[2]*m[2]+m[3]*m[3])+Math.abs(m[0]*m[2]+m[1]*m[3]));
const drawableError='自动截面仅支持数值 SVG 路径轮廓与描边；请在建模面板给出实际半宽及根梢延伸';

function strokeOf(attrs,previous) {
  const style={...attrs};for(const s of (attrs.style??'').split(';')){
    const colon=s.indexOf(':');if(colon>=0)style[s.slice(0,colon).trim()]=s.slice(colon+1).trim().replace(/\s*!important$/i,'');
  }
  if(/(?:^|;)\s*transform\s*:/i.test(attrs.style??'')||style.filter||style['vector-effect']==='non-scaling-stroke')throw Error(drawableError);
  const paint=style.stroke??previous.paint,width=userLength(style['stroke-width']??previous.width);
  if(!Number.isFinite(width)||width<0)throw Error(drawableError);
  return {paint,width,join:style['stroke-linejoin']??previous.join,miter:Number(style['stroke-miterlimit']??previous.miter)};
}

// Fit from source path edges once at binding time. A long straight edge also contributes intermediate samples.
function sampleOutline(model,treePath,basis,arc,callback){
  const path=treePath.slice(2);let tree=model.source.svg,stroke={paint:'none',width:1,join:'miter',miter:4};
  for(const i of path){stroke=strokeOf(tree[1],stroke);tree=tree[i];}
  const step=arc.length/128,err=step/4;let paths=0,points=0;
  function visit(n,m,parentStroke){
    const [tag,a]=n,ink=strokeOf(a,parentStroke);
    if(tag==='g'){
      for(const c of n.slice(2).filter(Array.isArray)){
        if(['title','desc','metadata','defs'].includes(c[0]))continue;
        visit(c,c[1].transform?mul(m,parseTransform(c[1].transform)):m,ink);
      }
      return;
    }
    if(tag!=='path')throw Error(drawableError);
    const scale=scaleOf(m),tolerance=err/scale,radius=ink.paint==='none'?0:ink.width*scale/2;
    const edges=contourEdges(a.d,tolerance).map(seg=>seg.map(p=>at(m,p)));paths++;
    // Cover stroke joins as well as the edge center. Only a true corner uses the miter bound.
    const dirs=edges.map(([a,b])=>{const v=minus(b,a),l=Math.hypot(...v)||1;return v.map(n=>n/l);});
    function join(i,j){
      if(!radius||ink.join!=='miter'||!edges[j]||Math.hypot(...minus(edges[j][1],edges[i][0]))>1e-8)return radius;
      return radius*Math.min(ink.miter,1/Math.sqrt(Math.max(1e-12,(1+dot(dirs[i],dirs[j]))/2)));
    }
    for(const [i,[a,b]] of edges.entries()){
      const count=Math.max(1,Math.ceil(Math.hypot(...minus(b,a))/step));
      for(let j=0;j<=count;j++){
        if(++points>150000)throw Error('源轮廓取样超出上限，请拆成独立曲线部件');
        const pad=j===0?join(i,(i+edges.length-1)%edges.length):radius;
        callback(a.map((v,k)=>v+(b[k]-v)*j/count),pad+err);
      }
    }
  }
  visit(tree,basis,stroke);
  if(!points)throw Error('没有可用于估计半宽的源轮廓，请局部指定截面');
  return {paths,points,chordTolerance:err};
}

function fitEnvelope(model,value,surfaces,axis) {
  const arc=arcTable(value.spine,value.tolerance??.3),bins=Math.min(16,Math.max(4,2*value.spine.length));
  const widths=Array(bins+1).fill(0),caps=[0,0];
  const segments=arc.points.slice(1).map((b,i)=>{const a=arc.points[i],v=minus(b,a),l=Math.hypot(...v);return {a,d:v.map(n=>n/l),l};});
  const coordinates=axis&&arc.points.map(p=>dot(minus(p,arc.points[0]),axis));
  if(coordinates?.some((v,i)=>i&&v<=coordinates[i-1]))throw Error('中线回折使边缘截面交叉，请分段绑定或手动给出截面');
  function measure(p,pad){
    let nearest=Infinity,selected=0,t=0,along=0,perp=0;
    if(axis){
      const pos=dot(minus(p,arc.points[0]),axis);
      while(selected<segments.length-1&&coordinates[selected+1]<pos)selected++;
      t=Math.max(0,Math.min(1,(pos-coordinates[selected])/(coordinates[selected+1]-coordinates[selected])));
      const {a,d,l}=segments[selected],offset=minus(p,a.map((n,k)=>n+t*d[k]*l));
      perp=Math.abs(axis[0]*offset[1]-axis[1]*offset[0]);
      caps[0]=Math.max(caps[0],-pos+pad);caps[1]=Math.max(caps[1],pos-coordinates.at(-1)+pad);
    }else for(const [i,{a,d,l}] of segments.entries()){
      const offset=minus(p,a),s=dot(offset,d),fraction=Math.max(0,Math.min(1,s/l)),normal=Math.abs(d[0]*offset[1]-d[1]*offset[0]);
      const distance=normal*normal+(s-fraction*l)**2;
      if(distance<nearest){nearest=distance;selected=i;t=fraction;along=s;perp=normal;}
    }
    const u=arc.u[selected]+t*(arc.u[selected+1]-arc.u[selected]),bin=Math.min(bins-1,Math.floor(u*bins));
    widths[bin]=Math.max(widths[bin],perp+pad);widths[bin+1]=Math.max(widths[bin+1],perp+pad);
    if(!axis&&selected===0)caps[0]=Math.max(caps[0],-along+pad);
    if(!axis&&selected===segments.length-1)caps[1]=Math.max(caps[1],along-segments[selected].l+pad);
  }
  const measured={paths:0,points:0,chordTolerance:0};
  for(const {id,local} of surfaces){
    const sample=sampleOutline(model,nodePath(model,id),local,arc,measure);
    measured.paths+=sample.paths;measured.points+=sample.points;measured.chordTolerance=Math.max(measured.chordTolerance,sample.chordTolerance);
  }
  if(surfaces.length>1)measured.targets=surfaces.map(s=>s.id);
  // An empty interval can occur where only part of a segmented logical strand is visible.
  const minWidth=Math.max(measured.chordTolerance,Number.EPSILON);
  return {widths:widths.map((v,i)=>[i/bins,Math.max(minWidth,v)]),caps,
    fit:{method:axis?'source-path-parallel-sections':'source-path-cross-sections',...measured,intervals:bins}};
}

export function prepareCurve(model,index,cmd,value) {
  const spaces=sourceSpaces(model.source.svg),restTarget=spaces.get(value.target)?.local;
  const basis=cmd.localToRoot??restTarget;
  if(!Array.isArray(basis)||basis.length!==6||!basis.every(Number.isFinite))throw Error('目标缺少有效的静止 SVG 坐标系');
  if(cmd.op==='curve.fromSpine'){
    const source=cmd.spineSource??value.spineSource??value.target,raw=index.get(source)?.[1]['data-spine'];
    if(!raw)throw Error('该片段没有源 data-spine。请选择含中线的发束，或用 structure.bind 的 spine 传入局部确认的至少三个 SVG 静止点');
    const numbers=raw.trim().split(/[\s,]+/).map(Number);
    if(numbers.length<6||numbers.length%2||!numbers.every(Number.isFinite))throw Error('源 data-spine 需要至少三个有效的坐标对');
    const sourceBasis=source===value.target?basis:mul(basis,mul(invert(restTarget),spaces.get(source).local));
    value.spine=numbers.flatMap((v,i)=>i%2?[]:[at(sourceBasis,[v,numbers[i+1]])]);value.space='svg-rest';
    if(source!==value.target)value.spineSource=source;else delete value.spineSource;
  }
  if(cmd.fit===true){
    if(!Array.isArray(value.spine)||value.spine.length<3||!value.spine.every(pair))throw Error('请传入至少三个有效的 SVG 静止中线点');
    const ids=cmd.fitTargets??[value.target];
    if(!Array.isArray(ids)||!ids.includes(value.target)||new Set(ids).size!==ids.length||ids.some(id=>!index.has(id)))throw Error('截面测量需要包含主片段的有效绘制对象列表');
    const toBasis=cmd.localToRoot?mul(basis,invert(restTarget)):null;
    const surfaces=ids.map(id=>({id,local:id===value.target?basis:toBasis?mul(toBasis,spaces.get(id).local):spaces.get(id).local}));
    if(value.fit?.method==='source-path-parallel-sections')delete value.sectionAxis;
    Object.assign(value,fitEnvelope(model,value,surfaces,value.sectionAxis));
    // Inside a wide bend the normals of neighbouring sections can cross even at rest.
    const isolated={...value,parent:undefined};
    const {mesh}=makeCurveRig({curves:[isolated],parameters:model.rig.parameters}).items.get(value.id);
    if(mesh.triangles.some(t=>signedArea(t.map(i=>mesh.vertices[i]))<=1e-8)){
      const chord=minus(value.spine.at(-1),value.spine[0]),length=Math.hypot(...chord);
      if(!length)throw Error('闭合中线需分段或手动指定截面');
      value.sectionAxis=chord.map(n=>n/length);
      Object.assign(value,fitEnvelope(model,value,surfaces,value.sectionAxis));
    }
  }
  return value;
}
