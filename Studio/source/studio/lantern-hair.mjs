import {group,patch,line,oval,hair,gold} from './lantern-face.mjs';

const light='#6bb2ad',shadow='#173149',outline='#1a223b';
const trim={'stroke':outline,'stroke-width':'3','stroke-linejoin':'round'};

function tail(side,x,sign){
  const fringe=group('sweep'+side,
    patch('M0 0C-23 47 22 98 2 171Q25 148 22 93Q34 137 21 208Q61 160 44 78Q52 102 67 132Q52 72 63 0Z',hair,trim),
    patch('M6 26Q29 61 16 135Q35 69 6 26Z',light),
    line('M11 49Q-2 159-8 170Q22 142 15 95',shadow));
  fringe[1].transform='translate('+x+' 235) scale('+sign+' 1)';
  return fringe;
}

export function backLocks(){
  return group('backHair',
    tail('L',68,1),tail('R',412,-1),
    patch('M68 287C58 221 55 128 126 69Q178 20 250 39C351 19 427 126 414 234C407 301 402 331 424 371L402 352Q407 392 441 416Q390 410 363 381Q376 429 402 445Q342 443 322 398Q331 445 365 467C290 457 268 407 262 355L220 347Q215 425 187 450L187 415Q156 452 98 452Q126 432 133 397Q104 424 51 427Q84 387 75 340L57 353Z','url(#deep)',trim),
    patch('M91 202C62 343 113 383 67 417C133 388 84 303 91 202ZM394 247Q374 352 420 404Q385 382 381 334Z','#205068'),
    line('M369 335Q362 390 391 417','#366c80',2));
}

function forelocks(){
  return group('fringe',
    patch('M71 236Q52 98 168 55Q234 24 298 52C405 74 427 211 396 265Q360 237 347 179Q343 227 361 245C318 231 279 201 265 151Q259 188 285 215Q227 201 218 147Q194 192 144 210L168 182Q133 201 126 236Q122 261 129 287C102 257 101 204 115 168Z',hair,trim),
    patch('M261 65Q241 131 305 197L277 149Q285 182 328 207Q273 132 297 76Q278 137 327 162Q304 120 311 82Z','#1b415c'),
    patch('M115 137Q179 56 245 69Q196 67 167 98Q187 88 214 89Q170 116 161 145L182 125C157 165 117 179 102 216Q109 176 131 143L111 166Z','#357483'),
    patch('M163 63Q211 42 240 53Q186 58 152 99Q166 78 184 70L153 83ZM296 64Q351 76 374 131L342 104L354 128Q316 98 296 64Z','#498a92'),
    patch('M124 124L145 103L141 112L168 99L164 108L198 100L168 119L166 115L147 127L149 120ZM276 98L304 104L311 114L297 111L298 115L276 107Z','#7cc4bb'),
    patch('M222 93Q196 178 118 221Q154 204 168 181L143 209Q206 192 222 124Q219 176 251 193Q225 150 239 98Z','#1e3e59'),
    line('M113 188Q146 143 180 127M251 88Q221 153 270 200M270 126Q274 138 285 154',shadow,1.8),
    line('M188 89Q213 66 244 64M311 76Q342 86 359 110M191 151Q178 167 158 181',light,2.3),
    patch('M200 58Q184 39 154 40Q187 30 217 55Q213 33 232 16Q215 45 237 60Z','#234965'),
    line('M230 60Q224 35 252 17',shadow,2.5),pin());
}

function sideLock(side,x,sign){
  const lock=group('sideHair'+side,
    patch('M-8 0Q-29 74-6 143Q4 171-5 210Q17 175 7 128Q25 168 12 193Q35 169 23 119Q2 56 25-18Z',hair,trim),
    patch('M-8 32Q-5 68 6 108Q-7 84-8 32ZM15 133Q25 155 18 178L27 168Q32 156 15 133Z','#469398'),
    line('M2 28Q-2 94 16 133M-19 37Q-24 102-10 136Q-4 149-7 164',shadow,1.8),
    line('M-10 81Q-8 99-3 112',light,1.8));
  lock[1].transform='translate('+x+' 166) scale('+sign+' 1)';
  return lock;
}

function pin(){
  return group('star-clasp',
    patch('M95 171Q119 144 160 139Q133 149 106 181ZM100 178L154 163Q134 181 105 186Z',gold,{stroke:'#815748','stroke-width':'1.6'}),
    oval(108,177,13,13,outline),oval(108,177,10,10,'#3c7783'),
    patch('M108 153L114 171L131 177L114 183L108 203L102 183L84 177L102 171Z',gold,{stroke:'#90503b','stroke-width':'1.2'}),
    patch('M108 165L112 176L108 189L104 177Z','#fff8d9'),
    oval(135,182,3,3,'#ffe799'),oval(99,153,2,2,'#fff4d1'));
}

export function lanternHair(){return [sideLock('L',116,1),sideLock('R',364,-1),forelocks()];}
