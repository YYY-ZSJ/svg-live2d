import {shapeTags} from './vector-objects.mjs';
import {sourceResourceUses} from './release-resources.mjs';

const native=new Set(['svg',...shapeTags]);
const passive=new Set(['a','switch','symbol','marker','view','tspan','textPath','filter']);
const timing=new Set(['animate','animateMotion','animateTransform','set','mpath']);
const metadata=new Set(['metadata','title','desc','namedview']);
const animatedCss=/(?:@keyframes\b|(?:^|[;{])\s*(?:animation(?:-name)?|transition(?:-property)?)\s*:)/i;

export function svgSupport(model) {
  const issues=[],ids=new Set(),links=[];
  function visit(n,path){
    if(!Array.isArray(n))return;
    const [name,a,...children]=n,tag=name.split(':').at(-1),id=a.id??null;
    if(id)ids.add(id);
    const add=(code,behavior,message)=>issues.push({code,behavior,id,path,tag:name,message});
    if(metadata.has(tag))return;
    if(timing.has(tag)){
      add('native-animation','native-clock','SVG 声明动画使用浏览器时钟，Studio 时间轴的跳转与导出尚未接管');
    }else if(tag==='image'){
      add('raster-image','editable-reference','图像引用可编辑，图中像素仍为位图');
    }else if(passive.has(tag)||/^fe[A-Z]/.test(tag)){
      add('native-only','preserved','原节点交由浏览器绘制，专用节点编辑和运动保真尚未覆盖');
    }else if(!native.has(tag)){
      add('unclassified-element','preserved','源树保留此节点，专用编辑与渲染等价性尚未验证');
    }
    if(animatedCss.test([a.style??'',...(tag==='style'?children.filter(c=>typeof c==='string'):[])].join('\n'))){
      add('css-animation','native-clock','CSS 动画与过渡未绑定到工程时间');
    }
    const link=a.href??a['xlink:href'];
    if(tag==='use'&&link&&!link.startsWith('#'))add('external-instance','unresolved','实例指向另一个文档，离线运行需要先引入原始图形');
    if(link?.startsWith('#')&&!['image','feImage'].includes(tag))links.push({id,path,tag:name,uri:link});
    let ordinal=0;
    for(const child of children)if(Array.isArray(child))visit(child,path+'/'+child[0]+'['+(++ordinal)+']');
  }
  visit(model.source.svg,'/'+model.source.svg[0]);
  for(const link of links)if(!ids.has(link.uri.slice(1)))issues.push({...link,code:'missing-reference',behavior:'unresolved',message:'本地引用缺少对应的源 ID'});
  for(const [uri,owners] of sourceResourceUses(model.source.svg)){
    if(!uri||uri.startsWith('data:')||Object.hasOwn(model.resources??{},uri))continue;
    const internal=uri.startsWith('#');
    if(internal&&ids.has(uri.slice(1)))continue;
    for(const id of owners)issues.push({code:internal?'missing-reference':'external-resource',behavior:'unresolved',id,uri,
      message:internal?'本地引用缺少对应的源 ID':'离线运行需要将此资源导入工程'});
  }
  return {source:model.source.name,revision:model.revision,issues};
}
