import {blankProject} from './project-settings.mjs';
import {documentSession} from './model.mjs';
import {indexTree} from './document-read.mjs';
import {fitEye} from './eye-fit.mjs';

const path=(id,d,fill)=>['path',{id,d,fill}];
function pupil(id,cx,cy,r,fill){
  return ['circle',{id,cx:String(cx),cy:String(cy),r:String(r),fill}];
}

export function separateEyes(){
  const model=blankProject('分图层眼睑与视线',320,180),{rig,source}=model;
  const top='M-54 0Q0 -63 54 0',outline=top+'Q0 56 -54 0Z';
  const defs=['defs',{}],eyes=['g',{id:'pair',transform:'translate(160 95)'}];
  source.svg.push(defs,eyes);
  rig.gazes=[];rig.forms=[];
  for(const p of ['blinkL','blinkR','gazeX','gazeY']){
    rig.parameters[p]={min:p.startsWith('gaze')?-1:0,max:1,default:0};model.pose[p]=0;
  }
  for(const side of ['L','R']){
    const lift='blink'+side,x=side==='L'?-72:72;
    const surface='eye'+side,aperture='aperture'+side,mask='lens'+side;
    defs.push(['clipPath',{id:mask},path('gate'+side,outline,'white')]);
    eyes.push(['g',{id:'scope'+side,transform:'translate('+x+' 0) rotate('+(x<0?-5:5)+')'},
      ['g',{id:surface},path(aperture,outline,'#f9fff6')],
      ['g',{id:'socket'+side,'clip-path':'url(#'+mask+')'},
        ['g',{id:'iris'+side},pupil('tone'+side,0,0,24,'#146faa'),pupil('dot'+side,0,0,10,'#042139')]],
      path('foreground'+side,'M-7 -33H-4V23H-7Z','#24c6ac'),
      ['g',{id:'glint'+side},pupil('spark'+side,8,-9,5,'#ff906c')],
      path('upper'+side,top+'Q0 -79 -54 0Z','#43183c'),
      path('lower'+side,'M-54 0Q0 56 54 0Q0 67 -54 0Z','#755447'),
      path('brow'+side,'M-41 -46Q-11 -64 30 -55Q-8 -58 -41 -41Z','#75231b')]);
    const members={white:[aperture],iris:['iris'+side],light:['glint'+side],upper:['upper'+side],
      lower:['lower'+side],brow:['brow'+side]};
    rig.eyes.push(fitEye(indexTree(source.svg),{surface,aperture,members,parameter:lift}));
    rig.gazes.push({surface,x:'gazeX',y:'gazeY',travel:[32,14]});
    rig.forms.push({id:'ink'+side,target:'dot'+side,pivot:[0,0],axes:[{parameter:'gazeY',keys:[-1,1]}],
      keys:[{at:[-1],value:{opacity:.2}},{at:[1],value:{opacity:1}}]});
  }
  model.animation={duration:2,tracks:{blinkL:[[0,0],[.5,1],[1,1],[1.5,0],[2,0]],
    blinkR:[[0,0],[.5,0],[1,1],[1.5,1],[2,0]],
    gazeX:[[0,-1],[.5,1],[1,0],[1.5,-1],[2,1]],gazeY:[[0,-.8],[1,1],[2,-.8]]}};
  documentSession(model);
  return model;
}
