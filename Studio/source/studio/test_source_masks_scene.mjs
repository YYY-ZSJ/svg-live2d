import {regularCage} from './keyforms.mjs';
import {blankProject} from './project-settings.mjs';
import {documentSession} from './model.mjs';

const rect=(id,x,y,width,height,fill)=>['rect',{id,fill,x:String(x),y:String(y),width:String(width),height:String(height)}];
const move=(target,from,to)=>({id:target,target,pivot:[0,0],axes:[{parameter:'slide',keys:[0,1]}],
  keys:[{at:[0],value:from},{at:[1],value:to}]});

// Mirror in authored space, then pan the window and its two independently moving children.
export function windowScene(){
  const limits={maskUnits:'userSpaceOnUse',x:'-60',y:'-32',width:'120',height:'64'};
  const svg=['svg',{xmlns:'http://www.w3.org/2000/svg',id:'drawing',viewBox:'0 0 320 180'},
    ['defs',{},
      ['clipPath',{id:'lens',transform:'translate(3 0)'},
        ['path',{'clip-rule':'evenodd',d:'M-53 -24H47V24H-53ZM-11 -7V7H5V-7Z'}]],
      ['linearGradient',{id:'fade'},
        ['stop',{offset:'0','stop-opacity':'.2'}],['stop',{offset:'1','stop-opacity':'1'}]],
      ['mask',{id:'soft',...limits,'mask-type':'alpha'},rect('shade',-50,-30,100,60,'url(#fade)')],
      ['mask',{id:'hole',...limits,'mask-type':'luminance'},rect('light',-46,-28,92,56,'white'),
        ['circle',{cx:'6',cy:'0',r:'13',fill:'black'}]],
      ['clipPath',{id:'lens2'},['circle',{r:'23'}]],
      ['clipPath',{id:'empty'}]],
    ['g',{id:'carrier',transform:'translate(84 48) scale(-1 1)',opacity:'.8','clip-path':'url(#lens)'},
      ['g',{id:'mist',mask:'url(#soft)'},rect('blue',-62,-32,124,64,'#0000ff'),rect('red',-28,-30,70,60,'#ff0000')]],
    ['g',{id:'rim',transform:'translate(234 48)',mask:'url(#hole)',opacity:'.75'},
      rect('green',-60,-32,120,64,'#00ff00'),rect('yellow',-35,-32,70,64,'#ffff00')],
    ['g',{id:'slidePane',transform:'translate(90 132)','clip-path':'url(#lens2)'},
      rect('beam',-70,-26,33,52,'#ff9900')],
    ['g',{id:'hidden',transform:'translate(240 134)','clip-path':'url(#empty)'},
      rect('lid',-44,-20,88,40,'#ffffff')]];
  const model=blankProject('跨层裁剪与渐隐',320,180);
  model.source.svg=svg;
  return animate(model,[
      move('carrier',{opacity:.5,move:[0,0]},{opacity:1,move:[-11,6]}),
      move('red',{move:[0,0]},{move:[-20,0]}),
      move('rim',{angle:0},{angle:24}),
      move('yellow',{move:[0,0]},{move:[28,0]}),
      move('slidePane',{move:[0,0]},{move:[35,1]}),
      move('beam',{move:[0,0]},{move:[73,0]}),
      move('lid',{move:[0,0]},{move:[-34,0]})]);
}

// Each eye path has a different owner. Their overlap must fade with the group only once.
export function inkWindow(){
  const m=windowScene();
  m.source.svg.push(['g',{id:'eye'},
    rect('white',184,108,120,48,'#ffffff'),rect('iris',223,112,36,40,'#204060'),
    rect('lash',184,108,120,5,'#202020')]);
  m.rig.forms.push(move('iris',{move:[0,0]},{move:[8,0]}));
  m.rig.materials=[{id:'close',target:'eye',parameter:'slide',keys:[{at:0,alpha:1},{at:1,alpha:0}]}];
  m.animation.materials=[{id:'soften',target:'mist',keys:[{at:0,alpha:1},{at:1,alpha:.35}]}];
  documentSession(m);
  return m;
}

export function toneWindow(){
  const m=inkWindow();
  m.rig.slots=[{id:'gaze',choices:{open:'eye'},active:'open',
    tint:{lightR:.75,lightB:.75,darkR:.1,darkG:.12,darkB:.06,alpha:.8}}];
  m.animation.propertyTracks=[{kind:'tint',id:'green',target:'gaze',channel:'lightG',keys:[[0,1],[.5,.8],[2,1]]}];
  m.rig.materials[0].keys=[
    {at:0,multiply:[.5,.8,1],add:[.1,0,.05],alpha:.8},
    {at:1,multiply:[.5,.2,.4],add:[.1,.1,.05],alpha:.2}];
  m.animation.materials.push({id:'haze',target:'carrier',
    keys:[{at:0},{at:1,multiply:[.75,1,.7],add:[.15,0,0],alpha:.72},{at:2}]});
  documentSession(m);
  return m;
}

function animate(model,forms){
  model.rig.parameters.slide={min:0,max:1};
  model.rig.forms=forms;model.pose.slide=0;
  model.animation={duration:2,tracks:{slide:[[0,0],[1,1],[2,0]]}};
  documentSession(model);
  return model;
}

export function ratioScene(){
  const model=blankProject('旋转子层与动态包围框',320,180);
  model.source.svg.push(
    ['defs',{},
      ['clipPath',{id:'ratio',clipPathUnits:'objectBoundingBox'},
        ['ellipse',{cx:'.46',cy:'.52',rx:'.41',ry:'.39'}]],
      ['linearGradient',{id:'fade'},
        ['stop',{offset:'0','stop-color':'black'}],['stop',{offset:'1','stop-color':'white'}]],
      ['mask',{id:'grad',maskContentUnits:'objectBoundingBox'},
        rect('range',.05,.1,.9,.8,'url(#fade)')]],
    ['g',{id:'box',transform:'translate(87 80) scale(-1 1)','clip-path':'url(#ratio)'},
      rect('paper',-32,-39,70,78,'#347dc9'),
      ['g',{id:'outer'},['g',{id:'inner'},rect('flag',8,-25,42,50,'#faa539')]]],
    ['g',{id:'band',transform:'translate(231 92)',mask:'url(#grad)'},
      rect('base',-59,-32,83,68,'#6ee0cf'),rect('rangeEnd',5,-20,34,80,'#bf2941'),
      rect('lead',55,-54,15,15,'#9a9e75')]);
  return animate(model,[
    move('box',{angle:-21},{angle:18}),
    move('outer',{angle:0},{angle:27}),
    move('inner',{angle:0},{angle:-27,move:[17,-8]}),
    move('rangeEnd',{move:[-16,-15]},{move:[19,3]}),
    move('lead',{visible:false},{visible:true,opacity:0})]);
}

export function warpedMask(){
  const model=blankProject('网格口罩和固定亮度图',320,180);
  model.source.svg.push(
    ['defs',{},
      ['clipPath',{id:'opening'},rect('boundary',40,45,66,90,'white')],
      ['mask',{id:'stripe',x:'25%',y:'.15',width:'.6',height:'70%'},
        rect('dim',-5,-10,65,165,'#777'),rect('bright',60,-10,95,165,'white')]],
    ['g',{id:'fabric'},
      ['g',{id:'hole','clip-path':'url(#opening)',opacity:'.8'},
        rect('paper',10,25,130,130,'red'),rect('tooth',48,28,22,124,'blue')]],
    ['g',{id:'patch',mask:'url(#stripe)',transform:'translate(180 30)'},
      rect('fixed',0,0,80,120,'lime'),rect('tip',36,0,44,120,'lime')]);
  const mesh=regularCage(5,20,140,140,2,2);
  model.rig.skins=[{id:'sheet',target:'fabric',mesh}];
  const offsets=mesh.vertices.map(([,y])=>[y===90?20:0,0]);
  return animate(model,[move('fabric',{},{offsets}),move('tooth',{},{move:[32,0]}),move('tip',{},{move:[40,0]})]);
}
