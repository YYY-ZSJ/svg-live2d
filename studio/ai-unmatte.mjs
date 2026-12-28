import {fields} from './ai-cues.mjs';
import {invert,unit} from './geometry.mjs';
import {copyId} from './vector-references.mjs';
import {walk} from './document-read.mjs';
import {layoutGeometry} from './vector-layout-geometry.mjs';
import {declarations} from './vector-style.mjs';

const grays={black:0,dimgray:105,gray:128,darkgray:169,silver:192,lightgray:211,gainsboro:220,whitesmoke:245,white:255};
const solidShapes=new Set(['path','rect','circle','ellipse','polygon','polyline']);
const affectsPaint=new Set(['all','fill','opacity','fill-opacity','visibility','display','mask','filter','mix-blend-mode','color-interpolation']);
const expected={mask:'none',filter:'none',visibility:'visible','mix-blend-mode':'normal','color-interpolation':'sRGB'};

function color(raw){
  if(typeof raw!=='string')return;
  const value=raw.trim().toLowerCase();
  if(/^#([\da-f]{3}|[\da-f]{6})$/.test(value)){
    const hex=value.length===4?value.slice(1).replace(/./g,'$&$&'):value.slice(1);
    return hex.match(/../g).map(part=>parseInt(part,16));
  }
  const name=value.replace(/grey$/,'gray');
  if(Object.hasOwn(grays,name))return Array(3).fill(grays[name]);
  const rgb=/^rgb\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})\s*\)$/.exec(value)?.slice(1).map(Number);
  if(rgb?.every(n=>n<=255))return rgb;
}

// 已知纸色只确定可行区间。取使三个前景通道均在 [0,255] 中的最小 alpha。
function lift(raw,paper){
  const rgb=color(raw);
  if(!rgb)throw Error('需要显式不透明 fill，支持 #RGB、#RRGGBB、无彩色名或整数 rgb(r,g,b)');
  const alpha=Math.max(...rgb.map((c,i)=>{
    const b=paper[i];
    return c===b?0:c<b?(b-c)/b:(c-b)/(255-b);
  }));
  if(alpha===0)throw Error('填色与纸色相同，无法区分留白和纸层。确认纸层后单独隐藏');
  if(alpha===1)return raw;
  const fg=rgb.map((c,i)=>paper[i]+(c-paper[i])/alpha);
  return '#'+[...fg,255*alpha].map(n=>Math.round(n).toString(16).padStart(2,'0')).join('');
}

function sharedNodes(tree){
  const shared=new Set();
  walk(tree,node=>{
    const [tag,attrs]=node;
    if(tag==='style'&&node.slice(2).join('').trim())throw Error('含 CSS 样式表，无法确认实际填色');
    if(['animate','animateColor','set'].includes(tag))throw Error('含 SVG 属性动画，无法确认静态填色');
    if(tag==='use')for(const key of ['href','xlink:href']){
      const ref=attrs[key]?.trim();
      if(!ref?.startsWith('#'))continue;
      const id=ref.slice(1);
      shared.add(id);
      if(id.includes('%'))try{shared.add(decodeURIComponent(id));}catch{/* 原画 ID 可直接含百分号。 */}
    }
  });
  return shared;
}

function checkLayer(item,shared){
  if(!item||!solidShapes.has(item.node[0]))throw Error('请选择可见的独立实色图元');
  for(let layer=item;layer;layer=layer.ancestor){
    if(layer.error)throw Error(layer.error);
    if(shared.has(layer.id))throw Error('图元或祖先被 use 复用，会影响其他实例');
    const attrs=layer.node[1];
    if(attrs.style&&declarations(attrs.style).some(d=>d.raw.trim()&&(!d.name||affectsPaint.has(d.name))))
      throw Error('内联 CSS 控制显色，请先确认实际填色');
    for(const name of ['opacity','fill-opacity']){
      const value=attrs[name];
      if(value!==undefined&&!/^(?:1|100%|1\.0+|100\.0+%)$/.test(String(value).trim()))throw Error('图元或祖先含 '+name+'，需核对已有透明度');
    }
    if(Object.entries(expected).some(([k,v])=>attrs[k]!==undefined&&attrs[k]!==v))
      throw Error('遮罩、滤镜、可见性或混合方式影响实际显色');
  }
}

function paperSpec(input,where){
  if(typeof input==='string')return {paper:color(input)};
  const {paper,keepBand:p}=fields(input,['paper','keepBand'],where+'.unmatte');
  if(!Array.isArray(p)||p.length!==4||!p.every(Number.isFinite)||p[0]===p[2]&&p[1]===p[3])
    throw Error(where+'.unmatte.keepBand 需要原画中不同的两点 [x1,y1,x2,y2]');
  let [x1,y1,x2,y2]=p;
  if(x1>x2||x1===x2&&y1>y2)[x1,y1,x2,y2]=[x2,y2,x1,y1];
  const dx=(x2-x1)/2,dy=(y2-y1)/2;
  return {paper:color(paper),coords:{x1:x1-dx,y1:y1-dy,x2:x2+dx,y2:y2+dy}};
}

// 重合色标形成硬边。把完整的原画坐标系映射回图元，错切时仅变换两点会转歪边界。
function protectBand(index,{id:target,matrix},coords,keep,lifted){
  const name=target+'-paper',id=index.has(name)?copyId(index,name):name;
  const transform=matrix.some((v,i)=>v!==unit[i])?'matrix('+invert(matrix).join(' ')+')':undefined;
  const stops=[{offset:.25,color:lifted},{offset:.25,color:keep},{offset:.75,color:keep},{offset:.75,color:lifted}];
  return {op:'gradient.set',id,target,type:'linearGradient',units:'userSpaceOnUse',...transform&&{transform},coords,stops};
}

export function planUnmatte({model,index},ids,matte,emit,where){
  const {paper,coords}=paperSpec(matte,where);
  if(!paper)throw Error(where+'.unmatte 需要准确的不透明纸色，如 #fefefe');
  if(new Set(ids).size!==ids.length)throw Error(where+' 的去纸色对象重复');
  const shared=sharedNodes(model.source.svg);
  const {entries}=layoutGeometry(model,index,{ids,measure:false});
  let changed=false;
  for(const id of ids){
    const item=entries.get(id),at=where+'.'+id+'.fill';
    try{
      checkLayer(item,shared);
      const raw=item.node[1].fill,value=lift(raw,paper);
      if(raw===value)continue;
      changed=true;
      emit(coords?protectBand(index,item,coords,raw,value):{op:'attr',id,name:'fill',value},at);
    }catch(error){error.at=at;throw error;}
  }
  if(!changed)throw Error(where+' 按指定纸色计算，所有目标仍需完全不透明');
}
