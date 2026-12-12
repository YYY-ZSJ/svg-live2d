// Browser SVG import mirrors import_svg.py; documentSession validates and migrates the resulting project.
import {requireVectorArt} from '../svg-live2d/template/vector-art.mjs';
import {passiveSvgIssue} from './svg-support.mjs';
const editable=new Set(['svg','g','path','polygon','polyline','rect','circle','ellipse','line','use','text','tspan','image','clipPath','mask','linearGradient','radialGradient','pattern']);
function size(el,name,defaultPx) {
  const match=/^([\d.]+)(px|in|mm|cm|pt|pc)?$/.exec(el.getAttribute(name)?.trim()??String(defaultPx));
  if(!match)throw Error('相对画幅需要 SVG viewBox');
  const scale={'':1,px:1,in:96,mm:96/25.4,cm:96/2.54,pt:96/72,pc:16};
  return Number(match[1])*scale[match[2]??''];
}
export async function importSvgFile(file) {
  const bytes=await file.arrayBuffer(),raw=new TextDecoder().decode(bytes);
  const dom=new DOMParser().parseFromString(raw,'image/svg+xml'),root=dom.documentElement;
  if(root.localName!=='svg'||dom.querySelector('parsererror'))throw Error('无法解析 SVG 文件');
  const view=root.hasAttribute('viewBox')?root.getAttribute('viewBox').trim().split(/[\s,]+/).map(Number):[0,0,size(root,'width',300),size(root,'height',150)];
  if(view.length!==4||!view.every(Number.isFinite)||Math.min(...view.slice(2))<=0)throw Error('SVG 画幅无效');
  const used=new Set(),counters=new Map();
  for(const n of [root,...root.querySelectorAll('[id]')])if(n.id){if(used.has(n.id))throw Error('原 SVG 中存在重复 ID '+n.id);used.add(n.id);}
  function tree(el,path){
    const attrs=[...el.attributes],ns=attrs.filter(v=>v.namespaceURI==='http://www.w3.org/2000/xmlns/');
    ns.sort((a,b)=>a.name<b.name?-1:a.name>b.name?1:0);
    const a=Object.fromEntries([...ns,...attrs].map(v=>[v.name,v.value])),tag=el.localName;
    const rejected=passiveSvgIssue(tag,a);
    if(rejected)throw Error('仅支持静态 SVG 图形与资源：'+(a.id??path)+' · '+rejected);
    if(editable.has(tag)&&!a.id){
      let i=counters.get(tag)??0;
      do {a.id='native-'+tag+'-'+(++i);} while(used.has(a.id));
      counters.set(tag,i);used.add(a.id);
    }
    const children=[];let ordinal=0;
    for(const n of el.childNodes){
      if(n.nodeType===1)children.push(tree(n,path+'/'+n.tagName+'['+(++ordinal)+']'));
      if((n.nodeType===3||n.nodeType===4)&&(n.data.trim()||['text','tspan','style'].includes(tag)||a['xml:space']==='preserve'))children.push(n.data);
    }
    return [el.tagName,a,...children];
  }
  const hash=await crypto.subtle.digest('SHA-256',bytes);
  const sha256=Array.from(new Uint8Array(hash),v=>v.toString(16).padStart(2,'0')).join('');
  const processingInstructions=[...dom.childNodes].filter(n=>n.nodeType===7&&n.target==='xml-stylesheet').map(n=>({target:n.target,data:n.data}));
  const source={name:file.name,sha256,svg:tree(root,'/'+root.tagName),...(processingInstructions.length?{processingInstructions}:{})};
  requireVectorArt(source,{allowDraft:true});
  return {format:'svg-live2d.studio',version:2,title:file.name.replace(/\.svg$/i,''),source,view,
    rig:{bone:null,surfaces:[],eyes:[],strands:[],occlusion:[],physics:[],parameters:{}},animation:{duration:4,tracks:{}},
    pose:{},revision:0,history:{cursor:0,entries:[]},provenance:{source:'imported-svg'}};
}
export function readBase64File(file) {
  return new Promise((resolve,reject)=>{
    const reader=new FileReader();
    reader.onload=()=>resolve(reader.result.slice(reader.result.indexOf(',')+1));
    reader.onerror=()=>reject(reader.error);
    reader.readAsDataURL(file);
  });
}
