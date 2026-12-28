import {mkdirSync, readFileSync, writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {expressionLesson} from '../../studio/example-expression.mjs';

const folder=process.argv[2];
if(!folder)throw Error('请指定一个新的输出目录');
const source=expressionLesson(undefined,{gold:true});
const script=JSON.parse(readFileSync(new URL('acting.json',import.meta.url)));
const ops=script.ops=[{op:'project.set',title:'再叫一声 · 琥珀'}];

// 只在这次表演的副本里，改用直接变换让弯眉保留整条原生笔触。
ops.push({op:'deformer.remove',id:'forehead'});
for(const i of [0,1])ops.push({op:'skin.remove',id:'material-brow'+i});
for(const [id,label] of Object.entries({tilt:'侧耳',doubt:'抬眉 / 将信将疑',corner:'抿唇 / 笑意',lift:'垂眼 / 仰视'}))
  ops.push({op:'param.set',id,value:{label,min:-1,max:1,default:0}});

function form(id,target,parameter,pivot,points){
  const axes=[{parameter,keys:points.map(([n])=>n)}];
  const keys=points.map(([n,value])=>({at:[n],value}));
  ops.push({op:'form.set',value:{id,target,pivot,axes,keys}});
}

function eyeControls(i,x){
  const eye='eye'+i,aperture='opening'+i,lash='lash'+i;
  // 开口只供眼睑求交使用。沿原眼眶上缘取半椭圆，闭眼以原有睫线落点为准。
  const restUpper=Array.from({length:17},(_,j)=>{
    const a=j*Math.PI/16;
    return [x-24*Math.cos(a),194-31*Math.sin(a)].map(n=>+n.toFixed(2));
  });
  const closedAnchors=[[x-24,194,195],[x,163,202.6],[x+24,194,195]];
  const members={white:[aperture,eye],upper:[lash],lower:[],iris:[],light:[],brow:[]};
  ops.push({op:'create',tag:'path',id:aperture,parent:'side'+i,attrs:{
    opacity:'0',d:'M'+(x-24)+' 194a24 31 0 1 0 48 0a24 31 0 1 0-48 0Z'}},
    {op:'create',tag:'path',id:lash,parent:'side'+i,attrs:{
      d:'M'+(x-21.55)+' 194a21.55 32.4 0 0 1 43.1 0',fill:'none',stroke:'#472841',
      'stroke-linecap':'round','stroke-width':'6.25'}},
    {op:'binding.set',kind:'eye',value:{surface:eye,parameter:'blink',aperture,members,restUpper,closedAnchors}});
  // 原有眨眼限重继续压制笑眼。临近合眼才关眼窗，留住星芒被眼睑遮住的过程。
  form('blink'+i,eye,'blink',[x,194],[[0,{}],[.915,{}],[.94,{visible:false}],[1,{visible:false}]]);
  form(lash,lash,'blink',[x,194],[[0,{opacity:0}],[.11,{}],[.62,{}],[.7,{opacity:0}],[1,{opacity:0}]]);
  form('lid'+i,'lid'+i,'blink',[x,196],[[0,{opacity:0}],[.62,{opacity:0,scale:[1.05,.35],move:[0,-3.5]}],
    [.702,{scale:[1.12,.47],move:[0,-2.7]}],[.88,{scale:[1.07,.86]}],[1,{}]]);
  form('raise'+i,'brow'+i,'doubt',[x,153],[[-1,{move:[0,-7],angle:i?6:-6}],[0,{}],[1,{move:[0,i?-8:4],angle:i?-7:13}]]);
  form('look'+i,'iris'+i,'lift',[x,194],[[-1,{move:[0,2.3]}],[0,{}],[1,{move:[0,-1.95]}]]);
}

eyeControls(0,139);
eyeControls(1,261);
form('incline','head','tilt',[200,247],[[-1,{angle:-7.5}],[1,{angle:7.5}]]);
form('curl','smile','corner',[200,250],[[-1,{scale:[.74,.48],angle:4,move:[1,1]}],[0,{}],[1,{scale:[1.15,1.16],angle:-5.4,move:[-1,-.8]}]]);
form('opening','mouth','open',[200,251],[[0,{scale:[1,.04],opacity:0}],[.04,{scale:[1,.06],opacity:0}],
  [.052,{scale:[1,.086]}],[.14,{scale:[1,.16]}],[1,{}]]);
form('lips','smile','open',[200,251],[[0,{}],[.04,{scale:[.8,.65]}],[.052,{opacity:0,scale:[.8,.65]}],[1,{opacity:0}]]);

mkdirSync(folder);
for(const [name,data] of Object.entries({source,script}))
  writeFileSync(join(folder,name+'.json'),JSON.stringify(data),{flag:'wx'});
