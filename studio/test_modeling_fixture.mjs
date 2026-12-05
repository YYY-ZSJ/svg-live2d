// A small authored SVG puppet with a patterned textile sleeve, a jointed arm and two cuffs.
import {regularCage} from './keyforms.mjs';

export function modelingFixture() {
  const svg=['svg',{xmlns:'http://www.w3.org/2000/svg',id:'drawing',viewBox:'0 0 200 120'},
    ['defs',{},
      ['linearGradient',{id:'cloth'},['stop',{offset:'0','stop-color':'#15aeb9'}],['stop',{offset:'1','stop-color':'#054961'}]],
      ['clipPath',{id:'cut'},['path',{d:'M0 -10 Q50 -18 98 -10 L98 10 Q45 17 0 10Z'}]]],
    ['rect',{id:'paper',width:'200',height:'120',fill:'#f4f0e8'}],
    ['g',{id:'character',transform:'translate(25 50)'},
      ['path',{id:'torso',d:'M-14 -22 Q-4 -32 15 -15 L12 37 L-19 37Z',fill:'#64687d'}],
      ['g',{id:'sleeve','clip-path':'url(#cut)'},
        ['rect',{id:'textile',x:'-2',y:'-20',width:'103',height:'40',fill:'url(#cloth)'}],
        ['path',{id:'seam',d:'M0 0 Q48 -6 98 0',fill:'none',stroke:'#fac650','stroke-width':'3'}],
        ['path',{id:'stitch',d:'M44 -18 L47 17 M53 -18 L56 17',fill:'none',stroke:'#e9ece4','stroke-width':'2'}]],
      ['g',{id:'hand',transform:'translate(98 0)'},['circle',{id:'palm',r:'9',fill:'#dc8a69'}],
        ['path',{id:'ring',d:'M2 -8 Q8 -8 9 0',fill:'none',stroke:'#f7c626','stroke-width':'3'}]],
      ['g',{id:'cuffs'},['path',{id:'blue',d:'M73 -14 L82 -14 L84 12 L76 13Z',fill:'#334957'}],
        ['path',{id:'gold',d:'M73 -14 L82 -14 L84 12 L76 13Z',fill:'#f8a328'}]]],
    ['g',{id:'badge'},['circle',{id:'red',cx:'172',cy:'87',r:'10',fill:'#ce363c'}],
      ['circle',{id:'fixed',cx:'172',cy:'67',r:'4',fill:'#191919'}],
      ['circle',{id:'teal',cx:'175',cy:'87',r:'10',fill:'#298381'}]]];
  const mesh=regularCage(-3,-20,107,40,4,2),weights=mesh.vertices.map(([x])=>{
    const w=Math.max(0,Math.min(1,(x-36)/28));return {upper:1-w,lower:w};
  });
  const common={min:0,max:1},angular={min:-65,max:65};
  return {format:'svg-live2d.studio',version:1,revision:0,title:'袖口关节与织物',view:[0,0,200,120],
    source:{name:'arm-textile.svg',svg},pose:{bend:0,turn:0,smile:0,wardrobe:0},
    rig:{parameters:{bend:angular,turn:angular,smile:common,wardrobe:common},surfaces:[],strands:[],eyes:[],occlusion:[],
      bones:[{id:'upper',parent:null,x:25,y:50,angle:0,length:49,drivers:{angle:[{parameter:'turn',gain:1}]}},
        {id:'lower',parent:'upper',x:49,y:0,angle:0,length:49,drivers:{angle:[{parameter:'bend',gain:1}]}}],
      skins:[{id:'woven',target:'sleeve',mesh,vertexWeights:weights},{id:'palm',target:'hand',weights:{lower:1}},
        {id:'nested',target:'ring',weights:{lower:1}},{id:'cuff',target:'cuffs',weights:{lower:1}}],
      forms:[{id:'bulge',target:'sleeve',axes:[{parameter:'smile',keys:[0,1]},{parameter:'bend',keys:[0,35]}],
        keys:[{at:[1,35],value:{offsets:mesh.vertices.map(([x,y])=>[0,Math.exp(-((x-48)**2)/320)*y*0.22])}}]},
        {id:'glint',target:'ring',axes:[{parameter:'smile',keys:[0,1]}],keys:[{at:[1],value:{move:[2,-1],opacity:0.75}}]}],
      constraints:[{id:'joint-limit',type:'limit',bone:'lower',min:-60,max:60}],
      slots:[{id:'wardrobe',choices:{navy:'blue',ochre:'gold'},active:'navy',parameter:'wardrobe',stops:[{at:0.5,choice:'ochre'}]}],
      orders:[{id:'depth',parent:'badge',targets:['teal','red'],parameter:'turn',range:[10,65]}]},
    animation:{duration:3,tracks:{turn:[[0,0],[1.5,28],[3,0]],bend:[[0,0],[1.5,35],[3,0]],
      smile:[[0,0],[1.5,1],[3,0]],wardrobe:[[0,0],[1.5,1],[3,0]]}},
    history:{cursor:0,entries:[]},inspection:{selected:'seam',point:0},provenance:{art:'本仓库手绘矢量验收试件',specified:'骨段、附件、绘序和修正形状人工定义',derived:'每帧计算局部骨姿态、蒙皮仿射片和双参数插值'}};
}
