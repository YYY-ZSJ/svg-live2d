import {drawable} from './modeling-check.mjs';
import {faceParts} from './face-forms.mjs';

const hints={
  face:/^(face|head|脸|头部|脸廓|脸型)$/,
  jaw:/^(jaw|下颌|下颚|下巴)$/,
  eye:/^(eye|eyes|eyegroup|眼|眼组|眼睛)$/,
  brow:/^(brow|brows|eyebrow|眉|眉毛)$/,
  cheek:/^(cheek|红晕|脸颊|腮红)$/,
  nose:/^(nose|鼻|鼻子)$/,
  mouth:/^(mouth|lips|mouthgroup|口|口组|嘴|嘴巴)$/,
  ear:/^(ear|ears|耳|耳朵)$/,
  fringe:/^(fringe|bangs|frontHair|刘海|前发)$/i,
  side:/^(sidehair|sidelock|侧发|鬓发)$/,
  back:/^(backhair|rearhair|后发|后发组)$/,
  trim:/^(ribbon|hairclip|发夹|配饰|蝴蝶结)$/
};

// Match only whole layer names, never labels embedded in e.g. eye-shadow or mouth-open.
function matchPart(label){
  const plain=label.toLowerCase().replace(/[. _-]/g,'').replace(/\d+$/,'');
  for(const value of [plain,plain.replace(/^(left|right|左|右)|(left|right|左|右|l|r)$/g,'')]){
    for(const [role,pattern] of Object.entries(hints))if(pattern.test(value))return role;
  }
}
export function faceCandidates(tree){
  const rows=[];
  function add(node,nested){
    if(typeof node==='string'||['defs','clipPath','mask','symbol','pattern','marker'].includes(node[0]))return;
    const [tag,attrs]=node,id=attrs.id;
    if(id&&drawable.has(tag)){
      const label=attrs['data-layer-name']??id,role=matchPart(label);
      rows.push({target:id,label:label===id?id:label+' · '+id,role:nested.has(role)?undefined:role});
      if(role)nested=new Set([...nested,role]);
    }
    for(const child of node.slice(2))add(child,nested);
  }
  add(tree,new Set());
  return rows;
}

export function faceRows(get,onEdit,selected,unbind){
  const list=get('parts'),source=get('source');
  function add(target,role,depth,id){
    if(!target)throw Error('请先选择图层');
    if(Array.from(list.children).some(e=>e.dataset.target===target))throw Error('已选取图层 '+target);
    const row=document.createElement('div'),title=document.createElement('span'),choice=document.createElement('select');
    const number=document.createElement('input'),drop=document.createElement('button');
    row.dataset.target=target;row.title=target;title.textContent=target;
    choice.append(...Object.entries(faceParts).map(([id,p])=>new Option(p.label,id)));
    choice.value=role;choice.setAttribute('aria-label',target+' 部位');
    number.type='number';number.min=-2;number.max=2;number.step=.01;number.value=depth??faceParts[role]?.depth??'';
    number.setAttribute('aria-label',target+' 深度');
    choice.onchange=()=>{number.value=faceParts[choice.value].depth;onEdit();};
    number.oninput=onEdit;
    drop.textContent='×';
    drop.title=id?(role==='face'?'请先将脸廓改派给另一层':'解除 '+target+' 的转头绑定，可撤销'):'取消选取 '+target;
    drop.setAttribute('aria-label',drop.title);
    drop.disabled=!!id&&role==='face';
    drop.onclick=()=>{if(id)return unbind(id);row.remove();onEdit();};
    row.append(title,choice,number,drop);list.append(row);
  }
  function populate(tree,prior){
    const options=faceCandidates(tree),chosen=selected();
    source.replaceChildren(...options.map(p=>new Option(p.label,p.target)));
    if(options.some(p=>p.target===chosen))source.value=chosen;
    list.replaceChildren();
    if(prior.length)for(const f of prior)add(f.target,f.face.role,f.face.depth,f.id);
    else for(const p of options)if(p.role)add(p.target,p.role);
  }
  function pick(){
    const target=selected();
    if(!target||!Array.from(source.options).some(o=>o.value===target))throw Error('请先在图层中选择一个绘图对象');
    source.value=target;
  }
  const read=()=>Array.from(list.children,row=>({target:row.dataset.target,
    role:row.querySelector('select').value,depth:row.querySelector('input').valueAsNumber}));
  return {populate,read,pick,append(){add(source.value,get('role').value);onEdit();}};
}
