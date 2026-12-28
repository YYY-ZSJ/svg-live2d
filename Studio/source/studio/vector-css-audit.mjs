import {sheetBlocks} from './vector-references.mjs';
import {declarations} from './vector-style.mjs';
import {statefulSelector} from './vector-runtime-css.mjs';
import {geometryStyle} from './vector-layout-geometry.mjs';

export function inspectSourceCss(css,sheet,emit){
  function properties(body,selector){
    const names=declarations(body).map(d=>d.name).filter(Boolean);
    if(names.some(n=>/^animation(?:-|$)|^transition(?:-|$)/i.test(n)))emit('css-animation','native-clock','CSS 动画与过渡未绑定到工程时间',selector);
    if(names.some(n=>geometryStyle.test(n+':')))emit('css-driven-geometry','limited-edit','定位或形状受 CSS 控制；静止排版或布尔工具可能要求改为源几何',selector);
  }
  function inspect(text){
    sheetBlocks(text,(raw,body)=>{
      const head=raw.replace(/^(?:\s|\/\*[\s\S]*?\*\/)+/,'').trim();
      if(/^@(media|supports|container|layer|scope)\b/i.test(head)){
        if(/^@(media|supports|container)\b/i.test(head))emit('conditional-style','environment-dependent','样式条件取决于视口或浏览器，预览与独立输出请分别核对',head);
        inspect(body);
      }else if(/^@(?:-\w+-)?keyframes\b/i.test(head))emit('css-animation','native-clock','CSS 关键帧使用浏览器时钟',head);
      else if(/^@font-face\b/i.test(head))emit('font-face','environment-dependent','文字度量依赖所声明的字体，请核对项目字体资源和导出环境',head);
      else if(!head.startsWith('@')){
        if(/\[\s*id\s*(?:\]|[~*^$|]?=)/i.test(head))emit('generated-id-selector','limited-edit','导入会为可编辑元素分配 ID，按 id 属性匹配的样式请与原图核对',head);
        if(statefulSelector.test(head))emit('stateful-selector','native-state','交互伪类或伪元素取决于实际绘制树和交互状态',head);
        properties(body,head);
      }
      return '';
    },raw=>{
      const match=raw.replace(/^(?:\s|\/\*[\s\S]*?\*\/)+/,'').match(/^@import\s+(?:url\(\s*["']?([^)"'\s]+)["']?\s*\)|"([^"]+)"|'([^']+)')/i);
      if(match)emit('external-stylesheet','external-style','外部样式表需要内联到 SVG，工程不会固定其嵌套依赖',null,match[1]??match[2]??match[3]);
      return '';
    });
  }
  if(!sheet){properties(css,null);return;}
  try{inspect(css);}catch{emit('unparsed-stylesheet','preserved','样式表结构无法完整分析，保留源文本供修订');}
}
