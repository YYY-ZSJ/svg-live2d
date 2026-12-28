const ink='#28253f',rose='#cb7580',shine='#fff9d8';
export const group=(id,...children)=>['g',{id},...children];
export const patch=(d,fill,attrs)=>['path',{d,fill,...attrs}];
export const oval=(x,y,a,b,fill,attrs)=>['ellipse',{cx:String(x),cy:String(y),rx:String(a),ry:String(b),fill,...attrs}];
export const line=(d,stroke=ink,width=2)=>patch(d,'none',{stroke,'stroke-width':String(width),'stroke-linecap':'round','stroke-linejoin':'round'});
export const gold='url(#gilt)',hair='url(#sea)';
const eyeOutline='M-35-6C-27-25 10-27 31-3Q24 17 1 18C-16 19-30 13-35-6Z';

function gradient(id,colors,radial=false){
  const tag=radial?'radialGradient':'linearGradient';
  return [tag,{id,...!radial&&{x1:'0',x2:'0',y1:'0',y2:'1'}},...colors.map((color,i)=>
    ['stop',{offset:String(i/(colors.length-1)),'stop-color':color,...radial&&{'stop-opacity':String(1-i/(colors.length-1))}}])];
}

export function lanternDefs(){
  return ['defs',{},
    gradient('sea',['#18324e','#235b69','#467d85','#244c61','#182f4c']),
    gradient('deep',['#1d3d57','#15263e','#111c35']),
    gradient('gilt',['#f5b45b','#ffec99','#c98248']),
    gradient('glow',['#643241','#b85936','#fcad48','#ffe690']),
    gradient('ivory',['#ffe0ce','#fff0df','#ffebd6','#ffdfc7']),
    gradient('rose',['#ff786c','#fb9686','#ffc8ac'],true),
    gradient('cloth',['#1c2e46','#31445b','#152339']),
    gradient('silk',['#fdf2d2','#ffd8a1','#df8e5b']),
    ['clipPath',{id:'eye-window'},patch(eyeOutline,'white')]];
}

function eye(side,x,sign){
  const reflection=sign===1?-1:1;
  const iris=group('pupil'+side,
    oval(0,-2,18.5,21,ink),oval(0,-1,16.5,18.5,'url(#glow)'),
    patch('M-13 7Q0 23 13 7Q4 13-1 10Q-7 12-13 7Z','#ffde71'),
    oval(0,-4,8,13,'#50283b'),oval(0,-5,5,9,'#361d34'),
    oval(reflection*9,-10,5.4,4.9,'#fffef2'),
    oval(reflection*2,-14,2.1,2.4,shine),
    oval(-reflection*9,8,3.8,2.5,shine),
    oval(reflection*11,6,1.6,1.8,shine));
  const eye=group('eye'+side,
    group('open'+side,
      patch(eyeOutline,'#fffdf6'),
      ['g',{'clip-path':'url(#eye-window)'},iris,
        patch('M-39-5Q-7-24 34-1L32-27H-40Z','#423452',{'fill-opacity':'.23'})],
      patch('M-44-15Q-38-8-32-13C-19-27 12-26 33-2Q12-18-5-17Q-32-17-32 2L-36-5L-43-5L-36-8Z',ink),
      patch('M-27-14L-35-24Q-28-19-21-18ZM-21-17L-27-26Q-21-22-15-19Z',ink),
      line('M-24 13Q-13 20 2 18M-19 16L-22 19M-14 18L-16 20','#7e484c',1.6),
      line('M-25-24Q-8-33 14-23','#c47568',1.6)),
    group('lid'+side,
      patch('M-42-5Q-36 1-29-1Q-4-12 28 3Q-4-6-27 4Q-32 6-42-5Z',ink),
      patch('M-35 0L-41-8L-30 0Z',ink)));
  eye[1].transform='translate('+x+' 253) scale('+sign+' 1)';
  return eye;
}

function brow(side,x,sign){
  const b=group('brow'+side,patch('M-34 4Q-17-10 26-1Q32-1 31 4Q30 6 24 5Q-8-4-34 4Z','#4c3542'));
  b[1].transform='translate('+x+' 209) scale('+sign+' 1)';
  return b;
}

function cheek(side,x){
  return group('cheek'+side,oval(x,287,36,17,'url(#rose)',{'fill-opacity':'.65'}),
    ...[-8,0,8].map(d=>line('M'+(x+d)+' 282l-3 6','#ed947f',1.3)),
    ...side==='R'?[oval(320,301,1.8,1.8,'#aa6b5b'),oval(326,299,1,1,'#bd7c68')]:[]);
}

export function lanternFace(){
  const outline='M106 225C99 120 166 96 240 96C328 96 385 135 374 233C368 289 355 324 332 343C311 361 263 395 240 395C217 395 176 364 148 343C122 321 110 275 106 225Z';
  return group('face',
    patch(outline,'url(#ivory)',{id:'jaw',stroke:'#7a4345','stroke-width':'2.8'}),
    patch('M119 221Q205 216 254 145Q262 193 310 214L302 196Q319 221 365 256C367 168 316 107 241 107Q136 100 119 221Z','#edb197',{'fill-opacity':'.3'}),
    group('skinWash',cheek('L',161),cheek('R',319)),
    eye('L',186,1),eye('R',294,-1),brow('L',186,1),brow('R',294,-1),
    group('nose',patch('M239 288Q239 294 235 299Q239 304 244 302Z','#e99d89'),
      line('M236 300l5 2','#be7369',1.3),oval(241,294,2,2.4,'#fff9e5')),
    group('mouth',
      group('vowel',patch('M221 328Q240 322 259 328Q257 357 240 357Q224 356 221 328Z','#773749'),
        patch('M224 328Q240 325 256 328L254 332Q240 335 226 332Z','#fff4df'),
        patch('M228 348Q239 337 253 347Q247 355 240 355Q232 355 228 348Z','#ee8185')),
      group('lipline',line('M220 329Q230 334 240 333Q251 334 260 329','#9c5056',2.5),
        line('M234 340Q240 342 246 339',rose,1.5))),
    group('hairline',patch('M105 275C86 168 135 98 218 96L220 121C170 127 143 151 137 183L129 227Q116 259 129 303Q112 276 116 241Z','#1f4159'),
      patch('M370 289Q366 266 355 244Q355 218 340 179Q331 145 255 131L243 96C344 77 394 181 373 262L362 246Z','#1b3954'),
      line('M119 234Q117 207 143 151M358 211Q355 195 340 156','#345e72',3)));
}

export function earring(side,x,sign){
  const ear=group('ear'+side,patch('M17-12Q-19-34-17-1Q-15 27 6 34Q24 40 17-12Z','#ffdebf',{stroke:'#82504f','stroke-width':'2.4'}),
    patch('M7 3Q-4-15-9-4Q-9 10 2 18Q-2 6 7 3Z','#ed957d'),
    group('chain'+side,line('M0 26V58','#b77046',2.4),oval(0,25,7,7,gold),
      patch('M0 47L9 62L0 78L-9 62Z',gold),patch('M0 53L5 62L0 70L-5 62Z','#14acaf'),
      line('M-1 56L-3 61',shine,1.3)));
  ear[1].transform='translate('+x+' 266) scale('+sign+' 1)';
  return ear;
}

export function brooch(){
  return [
    patch('M240 458L268 485L252 522L240 532L229 522L212 485Z',gold,{stroke:'#593540','stroke-width':'2'}),
    patch('M240 465L259 485L240 517L221 486Z','#196572'),
    patch('M240 469L254 485L240 496L225 485Z','#32b8b1'),
    patch('M240 469L230 484L244 482Z','#dbfbd5')
  ];
}
