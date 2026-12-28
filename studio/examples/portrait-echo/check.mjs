// 只检查本例的分档眼睑。改片时可以对新工程重新调用。
import assert from 'node:assert/strict';
import {neighbor64} from '../../bake-grid.mjs';
import {buildKeyform} from '../../keyforms.mjs';
import {sampleAuthoredMotion} from '../../motion-runtime.mjs';

export function checkLids(model,fps){
  const gates=Array.from({length:9},(_,i)=>{
    const form=model.rig.forms.find(f=>f.target==='lidGate'+(i+1));
    return buildKeyform(form);
  });
  const active=pose=>gates.flatMap((form,i)=>form(pose).visibility>=.5?[i+1]:[]);
  assert.deepEqual(active({blink:0}),[]);
  assert.deepEqual(active({blink:1}),[8,9]);
  for(let i=1;i<8;i++){
    const boundary=(i+.5)/8;
    for(const side of [-1,0,1]){
      const blink=neighbor64(boundary,side);
      assert.deepEqual(active({blink}),[side<0?i:i+1,9],'重叠或缺少眼睑 '+blink);
    }
  }
  let drawn=0;
  for(let i=0;i<model.animation.duration*fps;i++){
    const layers=active(sampleAuthoredMotion(model,i/fps));
    if(!layers.length)continue;
    assert.ok(layers.length===2&&layers[1]===9,'眼皮与额发要一起显示，帧号 '+i);
    drawn++;
  }
  assert.ok(drawn>0,'全片没有合眼过程');
  return drawn;
}
