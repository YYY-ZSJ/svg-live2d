const paintNames=new Set(['fill','stroke','color','stop-color','flood-color']);
const opacityNames=new Set(['opacity','fill-opacity','stroke-opacity','stop-opacity','flood-opacity']);
const choiceStyles={
  'mask-type':['alpha','luminance'],
  'fill-rule':['nonzero','evenodd'], 'clip-rule':['nonzero','evenodd'],
  'stroke-linecap':['butt','round','square'], 'stroke-linejoin':['miter','miter-clip','round','bevel','arcs'],
  'vector-effect':['none','non-scaling-stroke'], 'visibility':['visible','hidden','collapse'],
  'display':['none','inline','block','contents']
};
export const editableStyles=[...paintNames,...opacityNames,'stroke-width','stroke-dasharray','stroke-dashoffset','stroke-miterlimit','clip-path','mask',...Object.keys(choiceStyles)];
const globals=/^(inherit|initial|unset|revert|revert-layer)$/i;
const localUrl=/^url\(\s*(?:(["'])#([^"']+)\1|#([^\s)'"]+))\s*\)$/i;
const length=/^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?(?:%|px|pt|pc|em|rem|ex|in|cm|mm|q)?$/i;
const colorNames=new Set(('aliceblue antiquewhite aqua aquamarine azure beige bisque black blanchedalmond blue blueviolet brown burlywood cadetblue chartreuse chocolate coral cornflowerblue cornsilk crimson cyan darkblue darkcyan darkgoldenrod darkgray darkgreen darkgrey darkkhaki darkmagenta darkolivegreen darkorange darkorchid darkred darksalmon darkseagreen darkslateblue darkslategray darkslategrey darkturquoise darkviolet deeppink deepskyblue dimgray dimgrey dodgerblue firebrick floralwhite forestgreen fuchsia gainsboro ghostwhite gold goldenrod gray green greenyellow grey honeydew hotpink indianred indigo ivory khaki lavender lavenderblush lawngreen lemonchiffon lightblue lightcoral lightcyan lightgoldenrodyellow lightgray lightgreen lightgrey lightpink lightsalmon lightseagreen lightskyblue lightslategray lightslategrey lightsteelblue lightyellow lime limegreen linen magenta maroon mediumaquamarine mediumblue mediumorchid mediumpurple mediumseagreen mediumslateblue mediumspringgreen mediumturquoise mediumvioletred midnightblue mintcream mistyrose moccasin navajowhite navy oldlace olive olivedrab orange orangered orchid palegoldenrod palegreen paleturquoise palevioletred papayawhip peachpuff peru pink plum powderblue purple rebeccapurple red rosybrown royalblue saddlebrown salmon sandybrown seagreen seashell sienna silver skyblue slateblue slategray slategrey snow springgreen steelblue tan teal thistle tomato turquoise violet wheat white whitesmoke yellow yellowgreen transparent currentcolor').split(' '));

function functionalColor(value,visible) {
  const match=/^(rgb|rgba|hsl|hsla|hwb|lab|lch|oklab|oklch|color)\(([^()]*)\)$/.exec(value);
  if(!match)return false;
  const number='[+-]?(?:\\d+\\.?\\d*|\\.\\d+)(?:e[+-]?\\d+)?';
  const channel=new RegExp('^(?:none|'+number+'%?)$'),angle=new RegExp('^(?:none|'+number+'(?:deg|grad|rad|turn)?)$');
  const fn=match[1],args=match[2].trim(),comma=args.includes(',');
  if(comma && (!['rgb','rgba','hsl','hsla'].includes(fn) || args.includes('/')))return false;
  const sides=args.split('/');
  if(sides.length>2)return false;
  const parts=comma?args.split(',').map(s=>s.trim()):sides[0].trim().split(/\s+/);
  if(fn==='color' && !['srgb','srgb-linear','display-p3','a98-rgb','prophoto-rgb','rec2020','xyz','xyz-d50','xyz-d65'].includes(parts.shift()))return false;
  const alpha=comma && parts.length===4?parts.pop():sides[1]?.trim();
  if(alpha!==undefined && (!channel.test(alpha)||visible&&!(parseFloat(alpha)>0)))return false;
  const hue=['hsl','hsla','hwb'].includes(fn)?0:['lch','oklch'].includes(fn)?2:-1;
  return parts.length===3 && parts.every((v,i)=>(i===hue?angle:channel).test(v)) &&
    (!comma || !['hsl','hsla'].includes(fn) || parts.slice(1).every(v=>v.endsWith('%')));
}
export function checkStyle(index,name,value,{visible=false}={}) {
  if (!editableStyles.includes(name)) throw Error('不支持的外观属性 '+name);
  if (value===null) return;
  if (typeof value!=='string' || !value.trim() || /[;{}<>]/.test(value)) throw Error('请输入单项有效样式值');
  const v=value.trim().toLowerCase(),ref=value.trim().match(localUrl);
  if (ref) {
    if (!index.has(ref[2]??ref[3])) throw Error('找不到 SVG 样式资源 '+(ref[2]??ref[3]));
    if (!['fill','stroke','clip-path','mask'].includes(name)) throw Error('此属性不接受资源引用');
    return;
  }
  if (globals.test(v) || /^var\(--[\w-]+\)$/.test(v)) return;
  let ok=false;
  if (paintNames.has(name)) {
    if(visible&&/^(?:none|transparent|#[\da-f]{3}0|#[\da-f]{6}00)$/.test(v))throw Error(name+' 颜色不可见');
    ok=colorNames.has(v) || (['fill','stroke'].includes(name) && ['none','context-fill','context-stroke'].includes(v)) ||
       /^#(?:[\da-f]{3}|[\da-f]{4}|[\da-f]{6}|[\da-f]{8})$/.test(v) ||
       functionalColor(v,visible);
  } else if (opacityNames.has(name)) {
    const n=v.endsWith('%')?Number(v.slice(0,-1))/100:Number(v);
    ok=length.test(v) && Number.isFinite(n) && n>=0 && n<=1;
  } else if (name==='stroke-miterlimit') ok=Number.isFinite(+v) && +v>=1;
  else if (name==='stroke-width' || name==='stroke-dashoffset') ok=length.test(v) && (name==='stroke-dashoffset' || parseFloat(v)>=0);
  else if (name==='stroke-dasharray') ok=v==='none' || v.split(/[\s,]+/).every(s=>length.test(s) && parseFloat(s)>=0);
  else if (name==='clip-path' || name==='mask') ok=v==='none';
  else ok=choiceStyles[name]?.includes(v);
  if (!ok) throw Error('属性值无效 '+name);
}

// Split only at declaration boundaries. Data URLs, strings and CSS comments may themselves contain semicolons.
export function declarations(css) {
  let from=0,quote='',depth=0,comment=false;
  const out=[];
  for(let i=0;i<=css.length;i++) {
    const c=css[i],n=css[i+1];
    if (comment) {if(c==='*' && n==='/'){comment=false;i++;}continue;}
    if (c==='\\') {i++;continue;}
    if (quote) {if(c===quote)quote='';continue;}
    if (c==='/' && n==='*'){comment=true;i++;continue;}
    if (c==='"' || c==="'"){quote=c;continue;}
    if (c==='(')depth++;
    if (c===')')depth--;
    if ((c===';' && !depth) || i===css.length) {
      const raw=css.slice(from,i),clean=raw.replace(/\/\*[\s\S]*?\*\//g,'');
      const m=/^\s*([-\w]+)\s*:\s*([\s\S]*?)\s*$/.exec(clean);
      out.push({raw,name:m?.[1].toLowerCase(),value:m?.[2],important:/!\s*important\s*$/i.test(m?.[2]??'')});
      from=i+1;
    }
  }
  return out;
}

function sheetInfo(n,info) {
  if (typeof n==='string') return;
  if (n[0]==='style') {
    info.found=true;
    info.important ||= /!\s*important\b/i.test(n.slice(2).join('').replace(/\/\*[\s\S]*?\*\//g,''));
  } else for (let i=2;i<n.length;i++) sheetInfo(n[i],info);
}
export function planEffectiveStyle(model,index,cmd) {
  const attrs=index.get(cmd.id)?.[1];
  if (!attrs) throw Error('找不到 SVG 对象 '+cmd.id);
  const {name,value}=cmd;
  checkStyle(index,name,value);
  const sheets={found:false,important:false};
  sheetInfo(model.source.svg,sheets);
  const list=declarations(attrs.style??''), matches=list.filter(d=>d.name===name);
  const delta=(key,after)=>({scope:'attr',id:cmd.id,key,before:attrs[key]??null,after});
  if (value===null) {
    const out=Object.hasOwn(attrs,name)?[delta(name,null)]:[];
    if (matches.length) out.push(delta('style',list.filter(d=>d.name!==name).map(d=>d.raw).join(';')||null));
    return out;
  }
  if (!matches.length && !sheets.found && !list.some(d=>d.name==='all')) return [delta(name,value.trim())];
  const priority=sheets.important || list.some(d=>(d.name===name || d.name==='all') && d.important);
  const rest=list.filter(d=>d.name!==name).map(d=>d.raw).join(';').trimEnd();
  const replacement=(rest && !rest.endsWith(';')?rest+';':rest)+name+':'+value.trim()+(priority?' !important':'');
  return [delta('style',replacement)];
}

export function effectiveStyle(svg,id,name) {
  const el=svg?.getElementById(id);
  if (!el) return '';
  const value=getComputedStyle(el).getPropertyValue(name).trim();
  return value.replace(/url\(["']?[^#)]*#([^)'"]+)["']?\)/g,'url(#$1)');
}
