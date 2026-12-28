// Two drawings in the same coordinate system, with the same source paths.
// Only the settled and open transforms differ.
export function owlSource(open=false){
  const paint=(id,a,b)=>'<linearGradient id="'+id+'" x2="0" y2="1"><stop stop-color="'+a+'"/><stop offset="1" stop-color="'+b+'"/></linearGradient>';
  const rotation=(a,x,y)=>'rotate('+(open?a:0)+' '+x+' '+y+')';
  const star=(x,y,s)=>'<path fill="#ffe7ae" transform="translate('+x+' '+y+') scale('+s+')" d="M0 -8 Q.6 -.6 6 0 Q.6 .6 0 8 Q-.6 .6 -6 0 Q-.6 -.6 0 -8Z"/>';
  const stars=[[132,71,.62],[215,92,.46],[82,178,.55],[547,161,.7],[445,106,.48],[150,320,.8],[506,325,.42],[105,233,.28],[569,74,.45],[66,353,.45]];
  const pin=(x,y)=>'<g transform="translate('+x+' '+y+')"><circle r="15" fill="#483048" stroke="#edb764" stroke-width="4"/><circle r="7" fill="url(#metal)"/><path d="M-3 -3L3 3" stroke="#ad5f3f" stroke-width="2"/></g>';
  const lenses=id=>[274,366].map(x=>'<use xlink:href="#'+id+'" x="'+x+'" y="156"/>').join('');
  const dial=Array.from({length:24},(_,i)=>'<path transform="rotate('+i*15+')" d="M0 -49V-'+(i%3?46:41)+'"/>').join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="640" height="480" viewBox="0 0 640 480">
<defs>
  ${paint('sky','#121e42','#48638b')}${paint('back','#456b89','#365479')}
  ${paint('body','#427f92','#112c52')}${paint('metal','#ffe8a2','#c57b39')}
  ${paint('teal','#6ee6cd','#036284')}${paint('wing','#186582','#263b64')}
  <g id="sail">
    <path d="M-1 -16Q-55 -32 -93 23Q-134 81 -119 125Q-93 118 -67 97Q-71 110 -68 122Q-11 90 7 28Q16 -2 -1 -16Z" fill="url(#wing)" stroke="#172947" stroke-width="6"/>
    <path d="M-4 5Q-86 6 -111 100Q-83 82 -59 58L-70 88Q-43 75 -26 50L-29 69Q-6 43 -4 5" fill="url(#teal)" stroke="#e5ab55" stroke-width="4"/>
    <path d="M-112 103Q-97 50 -37 30M-101 100Q-79 91 -45 54M-53 95L-26 67" fill="none" stroke="#8bd9d1" stroke-width="3"/>
    <path d="M-3 -13 Q-74 -26 -116 65Q-93 34 -40 22L-55 36Q-31 34 -4 15Z" fill="url(#metal)" stroke="#3f3f57" stroke-width="3"/>
    <path d="M-17 -5Q-62 -6 -84 24Q-52 11 -21 9Z" fill="#7b4337"/>
    ${star(-60,48,.8)}
  </g>
  <g id="lens">
    <circle r="42" fill="url(#metal)" stroke="#402d44" stroke-width="5"/>
    <circle r="35" fill="#402d44"/>
    <path d="M-27 0Q0 -4 27 0" stroke="#e7b35e" stroke-width="2" fill="none"/>
  </g>
  <circle id="glass" r="27" fill="url(#teal)"/>
  <g id="iris">
    <circle r="20" fill="#132345"/><circle cx="-8" cy="-9" r="7" fill="#fff7dc"/>
    <circle cx="9" cy="5" r="2.8" fill="#fee399"/>
    <path d="M-23 9Q-7 32 19 20" stroke="#b2f1ce" stroke-width="2" fill="none"/>
  </g>
</defs>
<rect id="night" width="640" height="480" fill="url(#sky)"/>
<circle cx="320" cy="225" r="192" fill="url(#back)" stroke="#8ba0b0" stroke-width="1"/>
<circle cx="320" cy="225" r="184" fill="none" stroke="#a1bece" stroke-dasharray="1 9" stroke-width="3"/>
<path d="M530 33A35 35 0 1 0 560 92A39 39 0 0 1 530 33" fill="#ffde9d"/>
<path d="M0 365L66 309L198 412L374 340L465 377L579 299L640 338V480H0Z" fill="#2e4669"/>
<path d="M0 409Q82 358 174 424T313 437L423 398L496 413L568 359L640 408V480H0Z" fill="#1f3558"/>
<path d="M0 425Q90 397 154 440Q297 492 494 441L640 394V480H0Z" fill="#172448"/>
${stars.map(p=>star(...p)).join('')}
<path d="M50 158V57Q50 25 82 25H226M414 25H558Q590 25 590 57V158M50 367V415Q50 451 85 451H221M419 451H555Q590 451 590 415V367" fill="none" stroke="#b49162" stroke-width="1.5"/>
<path d="M320 308Q262 341 237 398Q293 384 320 351Q347 384 403 398Q378 341 320 308Z" fill="#216885" stroke="#1a2c4d" stroke-width="5"/>
<g transform="${rotation(21,320,338)}">
  <path id="chain" d="M320 338V409" stroke="#ecc670" stroke-width="4"/>
  <path id="jewel" d="M320 383L341 410L320 440L299 410Z" fill="url(#metal)" stroke="#422e42" stroke-width="4"/>
  <path id="crystal" d="M320 393L332 410L320 429L308 410Z" fill="url(#teal)"/>
</g>
<g transform="${rotation(57,245,220)}"><use id="flightL" transform="translate(245 220)" xlink:href="#sail"/></g>
<g transform="${rotation(-57,395,220)}"><use id="flightR" transform="translate(395 220) scale(-1 1)" xlink:href="#sail"/></g>
<path d="M245 204Q218 318 320 358Q422 318 395 204L320 139Z" fill="url(#body)" stroke="#172041" stroke-width="7"/>
<path d="M253 222Q240 308 320 350Q400 308 387 222" fill="none" stroke="#dc9f59" stroke-width="4"/>
${pin(245,220)}${pin(395,220)}
<g transform="translate(320 275)">
  <circle r="61" fill="url(#metal)" stroke="#2a2543" stroke-width="6"/>
  <circle r="52" fill="#fae4af" stroke="#aa633b" stroke-width="2"/>
  <circle r="36" stroke="#ce9155" fill="#f9d28c"/>
  <g stroke="#653832" stroke-width="2.4">${dial}</g>
  <path id="hour" transform="${rotation(-74,0,0)}" d="M-4 2L-6 -20L0 -33L6 -20L4 2Z" fill="#263454"/>
  <path id="minute" transform="${rotation(118,0,0)}" d="M-3 10L-3 -31L0 -45L3 -31L3 10Z" fill="#a54135"/>
</g>
${pin(320,275)}
<g id="helmet">
<path d="M220 72Q254 98 267 94Q320 63 373 94Q386 98 420 72Q418 114 409 134Q431 201 320 219Q209 201 231 134Q222 114 220 72Z" fill="url(#body)" stroke="#151f3d" stroke-width="7"/>
<path d="M229 93Q279 107 320 141Q361 107 411 93L394 133L320 191L246 133Z" fill="url(#metal)"/>
<use id="eyeL" xlink:href="#lens" x="274" y="156"/>
<use id="eyeR" xlink:href="#lens" x="366" y="156"/>
</g>
<g id="lenses">${lenses('glass')}</g>
<g id="pupils">${lenses('iris')}</g>
<g id="beak">
<path d="M320 151L335 171L320 202L305 171Z" fill="url(#metal)" stroke="#583543" stroke-width="3"/>
<path d="M320 156V190L330 171Z" fill="#b46532"/>
${star(320,107,1.65)}
</g>
${star(320,44,1)}
</svg>`;
}
