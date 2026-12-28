import {writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {strike} from '../example-strike.mjs';
import {blankProject} from '../project-settings.mjs';
import {regularCage} from '../keyforms.mjs';

const ink='#102737',brass='#e39542',gold='#ffcd72',light='#fff0a7';
const path=(d,fill)=>['path',{d,fill}];
const dot=(cx,cy,r,fill)=>['circle',{cx,cy,r,fill}];
const group=(id,...parts)=>['g',{id},...parts];
const gradient=(id,a,b)=>['linearGradient',{id,x1:0,y1:0,x2:.28,y2:1},
  ['stop',{offset:0,'stop-color':a}],['stop',{offset:1,'stop-color':b}]];

function harbor(){
  return group('harbor',
    ['rect',{width:360,height:280,fill:'url(#night)'}],
    dot(70,67,33,'#70b3c0'),dot(70,67,27,'#a7d3cd'),
    path('M14 81L43 78L91 79L126 82L62 84ZM62 91L114 88L141 91Z','#609cac'),
    ...[[18,30],[49,17],[151,50],[115,112],[313,65],[343,31],[187,13]].map(([x,y])=>dot(x,y,1.3,'#f0e5bf')),
    path('M0 188L42 178L75 191L111 163L146 172L207 138L262 174L321 122L360 106V280H0Z','#235568'),
    path('M0 191L75 203L124 191L156 204L281 173L312 151L360 160V280H0Z','#1b3f53'),
    path('M0 200H360V280H0Z','#286071'),
    path('M2 206H58L89 204H123L91 210H36ZM20 220H107L78 223H38ZM6 238L82 233L116 236Z','#5497a2'),
    path('M0 257L85 250L156 253L190 244H360V280H0Z','#163546'),
    ['ellipse',{cx:251,cy:261,rx:80,ry:8,fill:ink}]);
}

function courier(){
  return group('coat',
    path('M254 115Q290 84 313 122Q334 164 305 206L253 188Z',ink),
    path('M265 120Q300 91 310 129L304 161H276Z','#bf6841'),
    path('M291 105L301 108L308 158L298 176L296 125Z',gold),
    path('M281 118Q307 95 341 104L320 114L335 119Q305 119 288 141Z','#d45342'),
    path('M197 142Q204 110 259 117Q288 126 294 186L309 223Q244 249 178 213Z',ink),
    path('M202 146Q213 120 250 124Q291 132 286 188L298 217Q244 236 185 209Z','url(#coat-color)'),
    path('M204 165L201 205Q242 220 287 205L295 218Q241 232 185 209Z','#195368'),
    path('M247 139L257 142L237 219L229 218Z',ink),
    path('M250 140L255 142L236 217L232 216Z',gold),
    path('M194 185Q244 206 290 185L294 198Q243 216 188 199Z','#723e39'),
    path('M193 186Q244 208 290 186L291 190Q243 211 191 190Z',brass),
    dot(237,201,9,ink),dot(237,201,7,gold),dot(237,201,3,'#b65239'),
    path('M261 144Q299 131 305 178L290 193L266 183Z',ink),
    path('M266 148Q295 137 300 174L275 176Z','#4ab5ad'),
    path('M272 173L301 169L301 181L275 185Z',brass),
    path('M275 176L301 172V177L276 181Z',gold),
    path('M206 121Q241 142 277 103L284 126Q244 159 195 138Z','#ae4439'),
    path('M194 122Q237 138 278 113L275 123Q239 146 197 132Z','#fa7350'));
}

function hood(){
  return group('hood',
    path('M195 107Q166 81 196 51L203 25L224 43Q255 32 279 51L309 44L291 75Q305 109 264 129Q228 139 195 107Z',ink),
    path('M197 105Q172 75 201 53L205 33L222 48Q264 35 279 58L300 51L285 74Q297 106 261 123L230 123Z','url(#coat-color)'),
    path('M186 81Q193 50 223 48Q254 40 277 59Q224 47 186 81Z','#72d9bd'),
    path('M185 86Q250 68 287 84L282 70Q243 54 188 77Z','#d78e47'),
    path('M181 82Q224 65 284 77V82Q223 72 183 89Z',light),
    path('M191 92Q210 70 248 84Q271 91 253 114Q227 138 197 110Z',ink),
    dot(204,95,5,gold),dot(230,95,6,gold),dot(204,93,2,light),dot(229,92,2.5,light),
    path('M214 99L214 108L202 103Z','#f98e42'),
    dot(268,89,17,ink),dot(268,89,14,brass),dot(268,89,11,gold),dot(268,89,8,'#236576'),
    path('M265 94L269 80L272 86L279 90Z','#99eace'));
}

function mitten(){
  return group('mitt',
    path('M151 138L175 134Q189 127 211 127L231 127L249 145L243 169L227 179L191 175L169 170L151 166Z',ink),
    path('M157 142L211 132L230 132L244 146L238 165L225 173L159 164Z','#ba483e'),
    path('M159 142L218 132L239 142L234 151L169 154Z','#fc8050'),
    path('M187 139L194 135L195 170L185 168Z','#71383d'),
    path('M192 138L196 136L198 169L193 168Z',gold),
    path('M211 134L231 130L245 146L239 164L216 166L219 150Z',brass),
    path('M211 134L231 130L245 146L223 147Z',gold),
    path('M224 153L237 151L233 161L222 161Z','#6c3540'),
    dot(228,138,3,light));
}

function lantern(){
  return group('lantern',
    path('M72 150L179 148L183 162L72 161Z',ink),
    path('M75 153L178 151L179 155L75 157Z',brass),
    path('M149 149L158 141L172 143L180 153L174 167L156 167L149 162Z',ink),
    path('M153 150L161 145L171 147L175 154L170 161L157 162Z','#408894'),
    path('M145 144V166L134 170V141Z',brass),
    path('M139 142H144V166L139 168Z',light),
    dot(70,156,24,ink),dot(70,156,21,brass),dot(70,156,18,gold),dot(70,156,15,'#195567'),
    path('M70 133L75 150L86 156L75 162L70 179L65 162L54 156L65 150Z','#75e2cc'),
    path('M70 139L73 153L81 156L73 159L70 172L67 159L59 156L67 153Z',light),
    dot(70,156,4,'#ffffff'));
}

export function courierModel(){
  const m=blankProject('潮灯邮差 · 试灯',360,280);
  m.source.svg.push(['defs',{},gradient('night','#0f283f','#5699a6'),gradient('coat-color','#48bcac','#16677a')],
    harbor(),['g',{id:'pilot-art',transform:'translate(0 10)'},group('boots',path('M202 205L235 208L225 245L216 253H164Q157 224 192 226ZM255 202L286 203L305 246L300 253H248L246 235L264 228Z',ink),
      path('M179 237H216L219 245H168ZM255 238H291L301 246H252Z',brass)),
    courier(),hood(),group('ribbon',path('M242 48Q222 22 252 12L249 28Q264 18 275 31L248 50Z','#f5774b'),
      path('M246 45L244 26L248 36L262 30Z',gold)),mitten(),lantern()]);
  m.rig.parameters={tide:{min:-1,max:1,default:0}};
  m.pose={tide:0};
  m.rig.bones=[
    {id:'pilot',x:236,y:200,length:35,angle:0},
    {id:'shell',parent:'pilot',x:0,y:-47,length:40,angle:0},
    {id:'reach',parent:'shell',x:-5,y:14,length:62,angle:180},
    {id:'handle',parent:'reach',x:62,y:1,length:99,angle:0},
    {id:'tuft',parent:'shell',x:10,y:-95,length:32,angle:0,drivers:{angle:[{parameter:'tide',gain:13}]}}];
  m.rig.skins=[...Object.entries({boots:'pilot',coat:'shell',hood:'shell',ribbon:'tuft',lantern:'handle'})
    .map(([target,bone])=>({id:target,target,weights:{[bone]:1}})),
    {id:'red-cuff',target:'mitt',mesh:regularCage(151,127,98,52,8,4),weights:{reach:1},foldGuard:{minRatio:.03}}];
  m.rig.constraints=[{id:'hinge',type:'limit',bone:'handle',min:-34,max:36}];
  m.rig.attachments=[{id:'compass',kind:'point',bone:'handle',point:[99,0]}];
  m.animation={duration:1,loop:true,tracks:{tide:[[0,0],[.25,1],[.75,-1],[1,0]]}};
  return m;
}

export const practiceRequest={
  transfer:{from:'guard.json',parts:{sleeve:'mitt'},motion:'main',mirror:true,rebind:true,play:true,
    bones:{hip:'pilot',torso:'shell',arm:'reach',wrist:'handle'},constraints:{grip:'hinge'},attachments:{blade:'compass'}},
  times:[0,.25,.5,.75]
};

export function practice(folder='.'){
  for(const [file,data] of [['guard',strike()],['courier',courierModel()],['take',practiceRequest]])
    writeFileSync(join(folder,file+'.json'),JSON.stringify(data)+'\n',{flag:'wx'});
}
