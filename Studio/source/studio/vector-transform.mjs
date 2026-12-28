import {mul,invert,unit} from './geometry.mjs';
const number=/[-+]?(?:\d+\.\d*|\.\d+|\d+)(?:e[-+]?\d+)?/ig;
function matrixFor(name,v) {
  const [a,b,c]=v, rad=a*Math.PI/180;
  switch(name) {
    case 'matrix': if(v.length===6)return v; break;
    case 'translate': if(v.length===1 || v.length===2)return [1,0,0,1,a,b??0]; break;
    case 'scale': if(v.length===1 || v.length===2)return [a,0,0,b??a,0,0]; break;
    case 'rotate':
      if (v.length===1 || v.length===3) {
        const x=b??0,y=c??0,cs=Math.cos(rad),ss=Math.sin(rad);
        return [cs,ss,-ss,cs,x-cs*x+ss*y,y-ss*x-cs*y];
      }
      break;
    case 'skewX': if(v.length===1)return [1,0,Math.tan(rad),1,0,0]; break;
    case 'skewY': if(v.length===1)return [1,Math.tan(rad),0,1,0,0]; break;
  }
  throw Error('SVG 变换名称或参数数量无效 '+name);
}
export function parseTransform(source='') {
  if (typeof source!=='string') throw Error('SVG 变换必须是字符串');
  const functionPattern=/([a-zA-Z]+)\s*\(([^()]*)\)/g;
  let at=0,matrix=unit;
  for(const item of source.matchAll(functionPattern)) {
    if(!/^[\s,]*$/.test(source.slice(at,item.index))) throw Error('变换列表无效');
    if(item[2].replace(number,'').replace(/[\s,]/g,'')) throw Error('变换参数无效');
    const values=(item[2].match(number)??[]).map(Number);
    if(!values.every(Number.isFinite))throw Error('变换参数必须有限');
    matrix=mul(matrix,matrixFor(item[1],values));at=item.index+item[0].length;
  }
  if(!/^[\s,]*$/.test(source.slice(at)) || !matrix.every(Number.isFinite)) throw Error('变换列表无效');
  return matrix;
}
function ancestry(model,path) {
  const list=[model.source.svg];let node=list[0];
  for(const p of path.slice(2)){node=node[p];list.push(node);}
  return list;
}
// Remove common ancestry first, including the root viewport. Only the divergent branches need inversion.
export function changedParentTransform(model,path,parentPath) {
  const before=ancestry(model,path), after=ancestry(model,parentPath);
  let i=0;while(i<before.length-1 && i<after.length && before[i]===after[i])i++;
  function chain(nodes) {
    return nodes.reduce((m,n)=>{
      if (n[0]==='svg' || n[0]==='symbol') throw Error('跨 SVG 视口移动请显式使用 keepLocal');
      if (/\btransform\s*:/i.test(n[1].style??'')) throw Error('带 CSS 变换的对象请显式使用 keepLocal');
      return mul(m,parseTransform(n[1].transform??''));
    },unit);
  }
  const world=mul(invert(chain(after.slice(i))),chain(before.slice(i)));
  if (!world.every(Number.isFinite)) throw Error('变换超出数值范围');
  return 'matrix('+world.join(' ')+')';
}
