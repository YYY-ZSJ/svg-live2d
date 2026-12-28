import test from 'node:test';
import assert from 'node:assert/strict';
import {documentSession} from './model.mjs';
import {sampleAuthoredMotion} from './motion-runtime.mjs';
import {createInstance,loadModel} from './web-runtime.mjs';
import {exportWave,mixRate,stereoPcm} from './export-wave.mjs';
import {fox} from './example-fox.mjs';
import {readVisemes,mouthChannels,mouthShapes} from './viseme-cues.mjs';
import {mouthBinding,mouthFrame,mouthTimes,editMouth,visemeFile} from './viseme-bake.mjs';

const bake=cues=>({op:'viseme-bake',id:'speech',cues});
const clip=m=>m.animation.clips.find(c=>c.id==='speech');
const lips=(m,t)=>{const p=sampleAuthoredMotion(m,t);return mouthChannels.map(k=>p[k]);};

test('同幅同波形的三个音节分别驱动啊、衣、乌，闭唇和静音有别，声音不重采样',()=>{
  const samples=Float32Array.from({length:8*mixRate},(_,i)=>i%(mixRate*2)<mixRate?((i&128) ? .25 : -.25):0);
  const m=fox(Buffer.from(stereoPcm(samples))),s=documentSession(m),voice=exportWave(m);
  const cues='\uFEFFtime,shape,curve\r\n0,A,step\n.5,sil,step\n1,I,step\n1.5,sil,step\n2,U,step\n2.5,sil,step\n3,P,step\n3.5,sil,step';
  s.dispatch(bake(cues));
  for(const [i,shape] of ['A','I','U','M'].entries()){
    assert.deepEqual(lips(m,i+.25),mouthShapes[shape]);
    assert.deepEqual(lips(m,i+.75),mouthShapes.sil);
  }
  assert.deepEqual(exportWave(m),voice);
  const a=createInstance(loadModel(m));
  for(let i=0;i<240;i++){
    a.seek(i/60);const pose=a.observe().pose;
    assert.deepEqual(mouthChannels.map(k=>pose[k]),lips(m,i/60));
  }
  a.dispose();
});

test('Rhubarb TSV 和 JSON 在九种口形上等价，A 闭唇，X 与时长尾差静音，文件路径不写入工程',()=>{
  const m=fox(),s=documentSession(m),shapes=[...'ABCDEFGHX'];
  const rows=shapes.map((value,i)=>({value,start:i/10,end:(i+1)/10}));
  const json={metadata:{soundFile:'never-store-me.wav',duration:.9},mouthCues:rows};
  const tsv=rows.map(r=>r.start+'\t'+r.value).join('\n')+'\n0.90\tA\n';
  assert.deepEqual(readVisemes(tsv),readVisemes(json));
  s.dispatch(bake(json));
  assert.ok(!JSON.stringify(m).includes('never-store-me'));
  for(const [i,k] of ['M','CH','E','A','O','U','FV','L','sil'].entries())
    assert.deepEqual(lips(m,i/10+.01),mouthShapes[k]);
  assert.deepEqual(lips(m,.909),mouthShapes.sil);
  assert.equal(lips(m,.58)[2],.5);
  s.dispatch({...bake(tsv),transition:0});
  assert.deepEqual(lips(m,.599),mouthShapes.U);
  assert.deepEqual(lips(m,.6),mouthShapes.FV);
  const separate={mouthCues:[{start:.1,end:.11,value:'D'},{start:.4,end:.8,value:'A'}]};
  s.dispatch(bake(separate));
  assert.deepEqual(lips(m,.104),mouthShapes.A);
  assert.deepEqual(lips(m,.11),mouthShapes.sil);
  assert.deepEqual(lips(m,.7),mouthShapes.M);
  assert.deepEqual(lips(m,.81),mouthShapes.sil);
});

test('单点校对保留非同步键、切线、动作事件和其他属性，导出与重开精确往返',()=>{
  const m=fox(),s=documentSession(m),binding=mouthBinding(m);
  const at=time=>mouthFrame(m,clip(m),binding,time),edit=opts=>editMouth(m,clip(m),binding,opts);
  const extras=[{op:'motion-key',name:'blink',time:.5,value:.9},{op:'motion-key',name:'wide',time:1.211,value:.4,curve:[.1,.9,.8,.99]},
    {op:'motion-event',id:'hit',name:'hit',time:.2}];
  s.dispatch({op:'batch',commands:extras.map(op=>({...op,clip:'speech'}))});
  const before=structuredClone(m.animation),times=mouthTimes(clip(m),binding);
  const change=edit({time:1.211,values:{...at(1.211),wide:.72}});
  assert.equal(change.commands.length,1);s.dispatch(change);
  const expected=structuredClone(before);
  clip({animation:expected}).tracks.wide.find(k=>k[0]===1.211)[1]=.72;
  assert.deepEqual(m.animation,expected);
  assert.throws(()=>edit({time:1.211,to:1.2}),/已有/);
  s.dispatch(edit({time:1.211,to:1.222}));
  assert.deepEqual(clip(m).tracks.wide.find(k=>k[0]===1.222),[1.222,.72,[.1,.9,.8,.99]]);
  assert.deepEqual(mouthTimes(clip(m),binding),times.map(t=>t===1.211?1.222:t));
  s.dispatch(edit({time:.95,values:{...at(.95),open:.2}}));assert.equal(at(.95).open,.2);
  s.dispatch(edit({time:.95,remove:true}));assert.ok(!mouthTimes(clip(m),binding).includes(.95));
  const payload=visemeFile(clip(m),binding),now=structuredClone(m.animation);
  s.dispatch(bake([{shape:'O',time:.5}]));
  s.dispatch(bake(JSON.stringify(payload)));
  assert.deepEqual(documentSession(JSON.parse(JSON.stringify(m))).model.animation,now);
  for(let i=0;i<6;i++)s.dispatch({op:'undo'});
  assert.deepEqual(m.animation,before);
});

test('非法时间、字段、区间、长度、曲线与非目标片段均须拒绝，冲突不改工程',()=>{
  const m=fox(),s=documentSession(m),before=structuredClone(m);
  const archive=visemeFile(clip(m),mouthBinding(m));
  const invalid=[
    '',[],null,'time,shape\n0.2,A\n0.1,U','time,shape\n,A','time,shape,extra\n0,A,1',
    '0\tA\n1\tD','0\tX\n1\tX\n1\tA','time,shape,wide\n2,A,1.2',
    [{shape:'U',time:-1}],[{shape:'A',time:0,curve:[3,4,5,6]}],[{shape:'U',time:0,closed:null}],
    {mouthCues:[{start:0,end:2,value:'A'},{start:1,end:3,value:'X'}]},
    {mouthCues:[{start:0,end:1,value:'Y'}]},{mouthCues:[{start:0,end:5,value:'A'}]},
    {metadata:{duration:2},mouthCues:[{start:0,end:3,value:'A'}]},
    {...archive,duration:4.01},{...archive,version:0},{...archive,tracks:{...archive.tracks,wide:[[-1,.1]]}}
  ];
  for(const payload of invalid)assert.throws(()=>s.dispatch(bake(payload)));
  assert.throws(()=>s.dispatch({...bake(archive),channels:{wide:'open'}}));
  assert.deepEqual(m,before);
  s.dispatch({op:'expression-set',id:'smile',values:{open:1}});
  assert.throws(()=>s.dispatch({...bake(archive),id:'smile'}),/表情/);
});
