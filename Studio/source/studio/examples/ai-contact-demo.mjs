import {writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {indexTree} from '../document-read.mjs';
import {dial} from '../example-dial.mjs';
import {step} from '../example-step.mjs';

export const footContact={bone:'front',pick:[162,252],move:'hip',from:.375,to:.875,fps:24,fadeFrames:3};
export const handContact={attachment:'palm',target:'socket',move:'arm',from:.75,to:3.25,fps:24,fadeFrames:6};

// The handle artwork moved after the IK was approved. Leave its rig and
// action intact so the difference can be measured against the new socket.
export function shiftedDial(){
  const m=dial(),point=[8,-3];
  indexTree(m.source.svg).get('knob')[1].transform='translate('+point.join(' ')+')';
  m.rig.attachments.push({id:'socket',kind:'point',bone:'lever',point});
  return m;
}

export function practiceContact(folder='.'){
  const data={step:step({audio:false}),dial:shiftedDial(),heel:footContact,hand:handContact,
    plant:{contact:footContact,times:[.375,.5,.625,.875],region:[103,173,133,107]},
    hold:{contact:handContact,times:[.75,1.5,2,3.25],region:[139,86,247,126]}};
  for(const [file,item] of Object.entries(data))
    writeFileSync(join(folder,file+'.json'),JSON.stringify(item)+'\n',{flag:'wx'});
}
