const stars=Array.from({length:52},(_,i)=>{
  const x=(83+i*577)%1600,y=18+(i*i*113+29*i)%405;
  return i%7?'<circle cx="'+x+'" cy="'+y+'" r="'+(1+i%3*.5)+'"/>':
    '<path transform="translate('+x+' '+y+')" d="M-7 0Q0 0 0-10Q0 0 7 0Q0 0 0 10Q0 0-7 0"/>';
}).join('');

const sky=`<defs>
<linearGradient id="sky" x2="0" y2="1">
<stop stop-color="#1a294b"/><stop offset=".45" stop-color="#475797"/><stop offset=".7" stop-color="#bd86ad"/><stop offset="1" stop-color="#ffc6a0"/>
</linearGradient>
<radialGradient id="halo"><stop stop-color="#ffd4af" stop-opacity=".42"/><stop offset="1" stop-color="#ffd4af" stop-opacity="0"/></radialGradient>
</defs>
<path fill="url(#sky)" d="M0 0H1600V900H0Z"/>
<g fill="#fff5cf" opacity=".8">${stars}</g>
<circle cx="1220" cy="252" r="258" fill="url(#halo)"/>
<g fill="#fff1cc"><circle cx="1220" cy="252" r="102"/><circle cx="1220" cy="252" r="124" fill="none" stroke="#ffdeb0" opacity=".36" stroke-width="2"/></g>
<g fill="#e7aac0" opacity=".44">
<path d="M880 320Q934 306 1018 313Q1050 285 1106 309L1340 320Z"/>
<path d="M1198 361L1368 352Q1433 318 1470 352L1600 346V362Z"/>
<path d="M0 247L185 234Q247 196 322 226L520 247Z"/>
</g>`;

const hills=`<path fill="#716699" d="M0 423Q170 477 224 447T436 506L552 466L886 552L1114 486L1240 504L1525 403L1600 441V900H0Z"/>
<path fill="#4c5382" d="M0 410Q107 486 242 510T531 570L817 606L1086 544L1294 517L1480 467L1600 477V900H0Z"/>
<path fill="#373f6c" d="M0 489L175 517L298 570L664 643L895 628L1202 561L1449 537L1600 454V900H0Z"/>
<path fill="#6a6792" d="M0 608H1600V900H0Z"/>
<path fill="#b49ab5" d="M900 617L1297 613L1274 619L1529 622L1480 629L1210 627L914 632L1155 621Z M1103 650L1350 646L1411 653L1125 654Z M924 669L1230 661L1275 668Z"/>
<path fill="#ffc28e" d="M1124 614H1326L1221 621H1176ZM1198 631H1303L1173 637Z"/>`;

function pines(){
  const tree='<path d="M0-120L-21-76L-12-80L-32-44L-16-49L-42-11L-5-20L-4 0H4L5-20L42-11L16-49L32-44L12-80L21-76Z"/>';
  let out='';
  for(let i=0;i<45;i++){
    const x=i*37,y=688-160*Math.pow(Math.abs(x-850)/850,2);
    const scale=(.25+i%7*.11)*(1+Math.abs(x-850)/850);
    out+='<g transform="translate('+x+' '+y+')scale('+scale+')">'+tree+'</g>';
  }
  return '<g fill="#253957">'+out+'</g>';
}
const bank=pines()+`<path fill="#273856" d="M0 505Q311 634 522 662L728 688L1116 665L1358 626L1600 531V900H0Z"/>
<path fill="#52688a" d="M0 725Q186 665 691 693Q1308 667 1600 723V900H0Z"/>
<path fill="#3e5274" d="M0 817Q310 730 737 753L1073 746L1411 720L1600 738V900H0Z"/>
<path fill="#243851" d="M0 738L177 782L474 821L892 826L1310 796L1600 732V900H0Z"/>
<g fill="#ffd494"><circle cx="221" cy="697" r="4"/><circle cx="1372" cy="651" r="4"/><circle cx="1277" cy="696" r="3"/><circle cx="823" cy="688" r="4"/><circle cx="1551" cy="498" r="4"/></g>`;

const artwork={sky,hills,bank};
export function landscape(){
  return {name:'星月谷',color:'#1c294c',layers:[
    {name:'月色',art:'sky',depth:0,scale:1},
    {name:'远山与湖',art:'hills',depth:.14,scale:1.05},
    {name:'松林与石岸',art:'bank',depth:.45,scale:1.1}
  ].map(p=>({...p,x:0,y:0,opacity:1}))};
}
export function sceneImage(p){
  if(!p.art)return p.url;
  if(!Object.hasOwn(artwork,p.art))throw Error('未知内置背景 '+p.art);
  const svg='<svg xmlns="http://www.w3.org/2000/svg" width="1600" height="900" viewBox="0 0 1600 900">'+artwork[p.art]+'</svg>';
  return 'data:image/svg+xml;charset=utf-8,'+encodeURIComponent(svg);
}
