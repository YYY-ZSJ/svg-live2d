import {documentSession} from '../model.mjs';
import {elbowFixture} from '../test_elbow_fixture.mjs';
import {planEdits} from '../ai-edit.mjs';

export function elbowHold(){
  const m=elbowFixture();
  // Show the inner edges of the fabric even at an extreme bend.
  const cut=m.source.svg.find(n=>n[0]==='defs').find(n=>n[1]?.id==='cut');
  cut[2][1].d='M0 -18Q46 -21 98 -18V18Q48 21 0 18Z';
  m.title='翻袖 · 藏金扣';
  m.animation.tracks.wardrobe=[[0,0],[1,1],[2,1],[3,0]];
  const s=documentSession(m);
  for(const [id,grid] of [['lining',[10,8]],['trim',[20,8]]]){
    s.dispatch(planEdits(s,{mesh:{id,grid,preserveMotion:true}}).command);
  }
  s.dispatch({op:'order.set',value:{id:'reverse',parent:'character',targets:['cuffs','sleeve','lining','trim'],parameter:'bend',range:[-120,-30]}});
  return {...s.model,revision:0,history:{cursor:0,entries:[]}};
}
