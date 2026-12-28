import test from 'node:test';
import assert from 'node:assert/strict';
import {checkFilm,locate,newFilm,newShot,shotStart,totalFrames} from './scene-model.mjs';
import {passesAt} from './scene-sequence.mjs';
import {changeCanvas,filmHistory,reorderShot,resizeShot,setTransition} from './scene-edit.mjs';
import {sceneMix} from './scene-audio.mjs';
import {mixRate,stereoPcm} from './export-wave.mjs';

function overlapFilm(){
  const f=newFilm(null,{fps:24});
  f.shots=Array.from({length:3},(_,i)=>newShot(f,'#'+i,24));
  setTransition(f,1,'dissolve',9);
  setTransition(f,2,'wipe-left',5);
  return checkFilm(f);
}

test('前后两幕在交叠区各自推进，选中任意一幕不影响合成',()=>{
  const f=overlapFilm();
  assert.deepEqual(f.shots.map((s,i)=>shotStart(f,i)),[0,15,34]);
  assert.equal(totalFrames(f),58);
  for(let i=0;i<58;i++){
    const at=locate(f,i),parts=passesAt(at,673);
    assert.equal(at.index,i<15?0:i<34?1:2);
    assert.deepEqual(parts,passesAt(locate(f,i,at.index-1),673));
    assert.ok(parts.every(p=>p.local>=0&&p.local<p.shot.frames));
    assert.equal(parts.reduce((n,p)=>n+(p.right-p.left)*p.weight,0),673);
  }
  assert.equal(locate(f,19,0).local,19);
  assert.equal(locate(f,19,1).local,4);
  assert.equal(locate(f,19,0).blend.u,.5);
  assert.deepEqual(passesAt(locate(f,36),673).map(p=>[p.left,p.right]),[[0,337],[337,673]]);
  assert.throws(()=>locate(f,58),/超出/);
});

test('重叠不能越界或盖住整幕，变帧率按绝对边界，删除移幕可撤销',()=>{
  const h=filmHistory(overlapFilm()),original=h.film;
  for(const [index,kind,d] of [[0,'dissolve',1],[1,'dissolve',24],[1,'wipe-left',20],[2,'x',3],[1,'wipe-right',0]]){
    assert.throws(()=>h.edit(f=>setTransition(f,index,kind,d)),/转场/);
  }
  assert.throws(()=>h.edit(f=>resizeShot(f,1,12)),/转场/);
  assert.equal(h.film,original);
  h.edit(f=>changeCanvas(f,640,360,'30000/1001'));
  assert.equal(totalFrames(h.film),Math.round(58*30000/24024));
  assert.equal(shotStart(h.film,2),Math.round(34*30000/24024));
  h.undo();
  h.edit(f=>reorderShot(f,0,'down'));
  assert.equal(h.film.shots[1].name,'#0');
  assert.equal(h.film.shots[1].transition.frames,9);
  h.edit(f=>reorderShot(f,0,'delete'));
  assert.equal(totalFrames(h.film),43);
  assert.equal(h.film.shots[0].transition,undefined);
  h.undo();h.undo();
  assert.equal(h.film,original);
  h.edit(f=>setTransition(f,1,'cut'));
  assert.equal(totalFrames(h.film),67);
});

test('幕内双声道等幅交叉，公共音乐不跟随淡变，局部导出与全片对齐',()=>{
  const f=overlapFilm();
  const tone=new Float32Array(mixRate*2).fill(.5);
  f.sounds=[{id:'a',mime:'audio/wav',data:Buffer.from(stereoPcm(tone)).toString('base64')}];
  const cue={start:0,end:24,rate:1,offset:0,pan:-1,sound:'a',loop:true,fadeIn:0,fadeOut:0,volume:.5};
  for(const [i,s] of f.shots.entries())s.audio=[{...cue,pan:i===1?1:-1}];
  f.music=[{...cue,pan:0,end:totalFrames(f),volume:.2}];
  const full=sceneMix(checkFilm(f)),step=mixRate/24;
  assert.deepEqual(sceneMix(f,17,37),full.slice(2*17*step,2*37*step));
  for(let i=0;i<full.length;i+=2){
    assert.ok(Math.abs(full[i]+full[i+1]-.45)<.0001,'总电平 '+i);
  }
  for(const frame of [19.5,36.5]){
    const at=2*frame*step;
    assert.ok(Math.abs(full[at]-full[at+1])<1e-6);
  }
  setTransition(f,2,'cut');
  assert.equal(f.music[0].end,totalFrames(f));
  assert.equal(reorderShot(f,1,'insert'),2);
  assert.equal(f.music[0].end,totalFrames(f));
  checkFilm(f);
});
