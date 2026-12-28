import {documentSession} from './model.mjs';
import {indexTree} from './document-read.mjs';
import {hairTest} from './example-pendulum.mjs';

const path=(d,fill,opacity=1)=>['path',{d,fill,opacity:String(opacity)}];

export function veil(wav){
  const m=hairTest({wav}),head=indexTree(m.source.svg).get('head');
  m.title='琥珀 · 发束合成与星形镂空';
  const art=['g',{id:'bangs'},
    ['g',{id:'innerFringe'},
      path('M79 171Q97 96 186 81Q187 138 144 168L146 148Q111 170 95 214Q83 199 79 171Z','#e57c67',.75),
      path('M93 176Q119 150 141 125Q130 158 96 191Z','#ffbd86',.8)],
    ['g',{id:'outerFringe'},
      path('M77 146Q106 86 179 80Q167 124 126 144L126 133Q89 170 92 200Q69 173 77 146Z','#be4a67',.66),
      path('M84 150Q106 99 160 91Q112 109 84 150Z','#ffde8a',.91),
      path('M75 158Q78 188 92 200Q72 191 75 158Z','#7c2d52',.8)]];
  head.splice(head.findIndex(n=>n?.[1]?.id==='features'),0,art);
  m.rig.forms.push(...['innerFringe','outerFringe'].map((target,i)=>({
    id:target,target,pivot:[163,98],axes:[{parameter:'hair'+(1+i),keys:[-24,24]}],
    keys:[{at:[-24],value:{angle:-5}},{at:[24],value:{angle:5}}]
  })));
  m.rig.parameters.layer={min:0,max:1,default:1,label:'发束合成强度'};m.pose.layer=1;
  m.animation.tracks.layer=[[0,1],[.9,1],[1.4,.34],[2.3,1],[4,1]];
  m.rig.composites=[{id:'fringe',target:'bangs',alpha:.84,parameter:'layer',mode:'multiply',alphaMode:'atop'}];
  m.rig.bones=[{id:'shine',x:108,y:142,angle:0,length:10,drivers:{
    x:[{parameter:'yaw',gain:12}],y:[{parameter:'pitch',gain:4}],angle:[{parameter:'hair2',gain:.7}]}}];
  m.rig.attachments=[
    {id:'star',kind:'bounds',bone:'shine',points:[[0,-17],[4,-4],[14,0],[4,4],[0,17],[-4,4],[-14,0],[-4,-4]]},
    {id:'punch',kind:'clip',bounds:'star',target:'bangs',inverse:true}];
  documentSession(m);
  return m;
}
