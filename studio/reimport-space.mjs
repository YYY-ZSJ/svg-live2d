import {at,invert,mul,unit} from './geometry.mjs';
import {parseTransform} from './vector-transform.mjs';
import {layoutGeometry} from './vector-layout-geometry.mjs';
import {walk} from './document-read.mjs';

// Compare at material points in SVG units. A differently serialized matrix
// can agree at the origin while separating the far end of a long sleeve.
const tolerance=1e-7;
function moved(a,b,mesh){
  if(a.every((n,i)=>n===b[i]))return false;
  return mesh.vertices.some(p=>{
    const [x,y]=at(a,p),[u,v]=at(b,p);
    return Math.hypot(u-x,v-y)>tolerance;
  });
}

function assign(node,matrix,old){
  if(!matrix.every(Number.isFinite))throw Error('换稿坐标超出数值范围');
  const attrs=node[1],prior=old.get(attrs.id)?.[1].transform;
  const original=prior?parseTransform(prior):unit;
  if(!matrix.every((n,i)=>n===original[i]))attrs.transform='matrix('+matrix.join(' ')+')';
  else if(prior)attrs.transform=prior;
  else delete attrs.transform;
}

const drawing=child=>Array.isArray(child)&&!['title','desc','metadata'].includes(child[0]);
function checkArt(model,tree,groups){
  const targets=new Set();
  for(const {node,id} of groups.values()){
    const a=node[1];
    if(a['clip-path']||a.mask||a.filter||/(?:^|;)\s*(?:clip-path|mask|filter)\s*:/i.test(a.style??''))
      throw Error('keepSpace 不能移动带裁剪、蒙版或滤镜的组 '+id);
    targets.add(id);
    for(const child of node.slice(2)){
      if(!drawing(child))continue;
      if(!['g','path','rect','circle','ellipse','polygon','polyline','line','image','use','text'].includes(child[0]))
        throw Error('keepSpace 需要普通绘片，不能移动 '+id+' 内的 '+child[0]);
      if(child[1].id)targets.add(child[1].id);
    }
  }
  if(model.source.processingInstructions?.length)throw Error('keepSpace 无法核对外部样式');
  walk(tree,([tag,a,...content])=>{
    if(tag==='style'&&/(?:clip-path|filter|mask)\s*:/i.test(content.join('')))throw Error('keepSpace 无法核对样式表中的裁剪、蒙版或滤镜');
    const ref=a.href??a['xlink:href'];
    if(ref?.startsWith('#')&&targets.has(ref.slice(1)))throw Error('keepSpace 不能改写被复用的绘片 '+ref);
  });
}

// Restore the original world frame of each chosen mesh. Give its immediate
// children the inverse change, keeping the new ink in its authored position.
function restore(item,old,before,groups,skipped,mesh){
  const {id,node,matrix,ancestor}=item,frame=before.get(id).matrix;
  const parent=groups.has(ancestor?.id)?before.get(ancestor.id).matrix:item.parent;
  const local=mul(invert(parent),frame),delta=mul(invert(frame),matrix);
  invert(matrix); // A collapsed incoming group cannot define a material space.
  const actual=mul(parent,local);
  if(moved(actual,frame,mesh)||moved(mul(actual,delta),matrix,mesh))throw Error('坐标换算精度不足');
  assign(node,local,old);
  for(const child of node.slice(2)){
    if(!drawing(child)||groups.has(child[1].id)||skipped.has(child[1].id))continue;
    assign(child,mul(delta,parseTransform(child[1].transform)),old);
  }
}

export function reimportSpaces(model,tree,old,fresh,keepSpace,skipped){
  const meshes=new Map((model.rig.skins??[]).filter(s=>s.mesh).map(s=>[s.target,s.mesh]));
  if(!Array.isArray(keepSpace)||new Set(keepSpace).size!==keepSpace.length)throw Error('keepSpace 需要无重复的蒙皮组 ID 数组');
  for(const id of keepSpace){
    if(!meshes.has(id)||old.get(id)?.[0]!=='g'||fresh.get(id)?.[0]!=='g'||skipped.has(id))
      throw Error('keepSpace 需要新旧稿中同名、未跳过的网格蒙皮组 '+id);
  }
  const changed=new Set(),groups=new Map();
  if(!meshes.size)return {changed,aligned:[]};
  const frames=(svg,index)=>layoutGeometry({view:model.view,source:{svg}},index,{measure:false,includeHidden:true}).entries;
  const before=frames(model.source.svg,old),after=frames(tree,fresh);
  for(const [target,mesh] of meshes){
    if(old.get(target)?.[0]!=='g'||fresh.get(target)?.[0]!=='g')continue;
    const a=before.get(target),b=after.get(target),keep=keepSpace.includes(target);
    if(keep&&(!a?.matrix||!b?.matrix||b.error))throw Error('keepSpace 无法核对静止 SVG 变换或 CSS '+target);
    if(!a?.matrix||!b?.matrix||!moved(a.matrix,b.matrix,mesh))continue;
    if(keep)groups.set(target,b);
    else changed.add(target);
  }
  if(groups.size){
    checkArt(model,tree,groups);
    for(const [id,item] of groups){
      try{restore(item,old,before,groups,skipped,meshes.get(id));}
      catch(error){throw Error('keepSpace '+id+' '+error.message);}
    }
  }
  return {changed,aligned:[...groups.keys()]};
}
