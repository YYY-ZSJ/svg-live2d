import {passiveSvgIssue} from './svg-dom.mjs';
export {passiveSvgIssue} from './svg-dom.mjs';
import {shapeTags} from './vector-objects.mjs';
import {sourceResourceUses} from './release-resources.mjs';
import {inspectSourceCss} from './vector-css-audit.mjs';
import {simpleSelector,selectorMayMatch} from './vector-layout-geometry.mjs';

const native=new Set(['svg',...shapeTags]);
const passive=new Set(['a','switch','symbol','marker','view','textPath','filter']);
const timing=new Set(['animate','animateMotion','animateTransform','set','mpath']);
const metadata=new Set(['metadata','title','desc','namedview']);

function size(attrs,name,defaultPx) {
  const match=/^([\d.]+)(px|in|mm|cm|pt|pc)?$/.exec(attrs[name]?.trim()??String(defaultPx));
  if(!match)throw Error('相对画幅需要 SVG viewBox');
  const scale={'':1,px:1,in:96,mm:96/25.4,cm:96/2.54,pt:96/72,pc:16};
  return Number(match[1])*scale[match[2]??''];
}

export function svgCanvas(attrs){
  const view=attrs.viewBox!=null?attrs.viewBox.trim().split(/[\s,]+/).map(Number):[0,0,size(attrs,'width',300),size(attrs,'height',150)];
  if(view.length!==4||!view.every(Number.isFinite)||Math.min(...view.slice(2))<=0)throw Error('SVG 画幅无效');
  return view;
}

export function svgSupport(model) {
  const issues=[],ids=new Set(),links=[],styles=[],locations=new Map(),seen=new Set();
  function add(at,code,behavior,message,details={}){
    const key=JSON.stringify([at.path,code,details.selector,details.uri]);
    if(seen.has(key))return;seen.add(key);issues.push({...at,code,behavior,message,...details});
  }
  function visit(n,path,root=false){
    if(!Array.isArray(n))return;
    const [name,a,...children]=n,tag=name.split(':').at(-1),id=a.id??null,at={id,path,tag:name};
    locations.set(n,at);if(id)ids.add(id);
    if(metadata.has(tag))return;
    const rejected=passiveSvgIssue(tag,a);
    if(rejected)add(at,'blocked-content','rejected',rejected+'，编辑器仅接受静态 SVG 资产');
    else if(timing.has(tag))add(at,'native-animation','native-clock','SVG 声明动画使用浏览器时钟，Studio 时间轴的跳转与导出尚未接管');
    else if(tag==='image')add(at,'raster-image','editable-reference','图像引用可编辑，图中像素仍为位图');
    else if(passive.has(tag)||/^fe[A-Z]/.test(tag))add(at,'native-only','preserved','原节点交由浏览器绘制，专用节点编辑和运动保真尚未覆盖');
    else if(!native.has(tag))add(at,'unclassified-element','preserved','源树保留此节点，专用编辑与渲染等价性尚未验证');
    if(!root&&tag==='svg')add(at,'nested-viewport','limited-edit','嵌套 SVG 拥有独立视口，跨视口排版与换父需要单独处理');
    if(['text','tspan'].includes(tag)&&children.some(Array.isArray)&&children.some(c=>typeof c==='string'&&c.trim()))add(at,'mixed-text','limited-edit','文字混合了直接文本和子节点；可按有 ID 的 tspan 编辑，跨段替换需拆分');
    if(a.style)styles.push([at,a.style,false]);
    if(tag==='style')styles.push([at,children.filter(c=>typeof c==='string').join(''),true]);
    const link=a.href??a['xlink:href'];
    if(tag==='use'&&link&&!link.startsWith('#'))add(at,'external-instance','unresolved','实例指向另一个文档，离线运行需要先引入原始图形',{uri:link});
    if(link?.startsWith('#')&&!['image','feImage'].includes(tag))links.push([at,link]);
    let ordinal=0;
    for(const child of children)if(Array.isArray(child))visit(child,path+'/'+child[0]+'['+(++ordinal)+']');
  }
  visit(model.source.svg,'/'+model.source.svg[0],true);
  for(const [owner,css,sheet] of styles)inspectSourceCss(css,sheet,(code,behavior,message,selector,uri)=>{
    if(code==='generated-id-selector'&&![...ids].some(id=>/^native-.+-\d+$/.test(id)))return;
    const targets=selector&&simpleSelector.test(selector)&&code==='css-driven-geometry'?[...locations].filter(([n])=>selectorMayMatch(selector,n[0],n[1])).map(([,at])=>at):[];
    for(const at of targets.length?targets:[owner])add(at,code,behavior,message,{...(selector?{selector}:{}),...(uri?{uri}:{})});
  });
  const unresolved=(at,uri)=>{
    if(!uri||uri.startsWith('data:')||Object.hasOwn(model.resources??{},uri))return;
    if(seen.has(JSON.stringify([at.path,'external-stylesheet',null,uri])))return;
    const internal=uri.startsWith('#');if(internal&&ids.has(uri.slice(1)))return;
    add(at,internal?'missing-reference':'external-resource','unresolved',internal?'本地引用缺少对应的源 ID':'离线运行需要将此资源导入工程',{uri});
  };
  for(const [at,uri] of links)unresolved(at,uri);
  sourceResourceUses(model.source.svg,(uri,node)=>{const at=locations.get(node);if(at)unresolved(at,uri);});
  const top=locations.get(model.source.svg);
  for(const pi of model.source.processingInstructions??[]){
    if(pi.target==='xml-stylesheet'){
      const uri=pi.data.match(/\bhref\s*=\s*(["'])(.*?)\1/i)?.[2];
      add(top,'stylesheet-pi','import-metadata','原 SVG 的外部样式处理指令已记入工程；预览和导出需要内联样式',uri?{uri}:{});
    }
  }
  return {source:model.source.name,revision:model.revision,issues};
}
