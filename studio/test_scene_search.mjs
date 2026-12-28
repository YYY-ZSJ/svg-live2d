import test from 'node:test';
import assert from 'node:assert/strict';
import {blankProject} from './project-settings.mjs';
import {newFilm,newShot,newActor,actorTime,actorModel,checkFilm} from './scene-model.mjs';
import {sceneBrief} from './scene-brief.mjs';
import {findScene} from './scene-search.mjs';
import {shotProofFrames} from './scene-sheet.mjs';
import {composeScene} from './scene-recipe.mjs';
import {layerPlacement} from './motion-layers.mjs';

function film(){
  const model=blankProject('巡夜猫',400,400);
  model.animation={duration:2,tracks:{},clips:[
    {id:'line',label:'对白回复',duration:1.5,tracks:{}},
    {id:'nod',label:'点头',duration:.2,tracks:{}}
  ],layers:[
    {id:'react',clip:'nod',start:.5,end:.75,enabled:true,mode:'override',weight:1,offset:0,rate:1,loop:false}
  ]};
  const draft=newFilm(model);
  draft.shots[0].name='招呼';
  const shot=newShot(draft,'微光回应',72);
  draft.shots.push(shot);shot.transition={kind:'dissolve',frames:8};
  const actor=newActor(draft,shot,'m1');
  shot.actors.push({...actor,start:4,end:69,offset:.25,rate:1.5,loop:true,clip:'line',overlay:{start:.5,end:1.25}});
  draft.captions=[{start:38,end:44,text:'重逢'}];
  shot.captions=[{start:1,end:11,text:'晚风很轻。'},{start:18,end:35,text:'我听见了。'}];
  return checkFilm(draft);
}

test('命中命名镜头和单句字幕，按转场重叠计算实际帧号与秒数',()=>{
  const f=film(),before=structuredClone(f);
  const query={find:'回应'},detail=sceneBrief(f,query).focus;
  assert.deepEqual(detail.matches,[{kind:'shot',shot:1,name:'微光回应',frames:[40,112],seconds:[1.666667,4.666667]}]);
  assert.deepEqual(shotProofFrames(f,query,detail),[40,76,111]);
  const row=sceneBrief(f,{find:'听见',kind:'caption'}).focus.matches[0];
  assert.deepEqual(row,{kind:'caption',shot:1,caption:1,text:'我听见了。',frames:[58,75],seconds:[2.416667,3.125]});
  assert.deepEqual(sceneBrief(f,{shot:1,caption:1}).focus,row);
  const global=sceneBrief(f,{find:'重逢',shot:1}).focus.matches[0];
  assert.deepEqual(global.shots,[0,1]);assert.equal(global.shot,undefined);
  assert.deepEqual(sceneBrief(f,{caption:0}).focus,global);
  assert.deepEqual(f,before);
});

test('叠加按实际入点、偏移、变速和循环拆段，主轴原生层与独播片段分开',()=>{
  const f=film(),query={find:'LINE',kind:'overlay',limit:1};
  const first=findScene(f,query);
  assert.deepEqual(first,{matches:[{kind:'overlay',shot:1,actor:0,model:'m1',clip:'line',frame:4,frames:[48,60],seconds:[2,2.5]}],next:1});
  const more=findScene(f,{...query,cursor:first.next});
  assert.deepEqual(more.matches[0].frames,[80,92]);assert.equal(more.next,undefined);
  assert.deepEqual(findScene(f,{find:'对白'}).matches.map(r=>r.frames),[[48,60],[80,92]]);
  assert.deepEqual(findScene(f,{find:'react',kind:'layer',shot:1}).matches.map(r=>r.frames),[[48,52],[80,84]]);
  assert.deepEqual(findScene(f,{find:'夜猫',kind:'actor'}).matches.map(r=>r.frames),[[0,48],[44,109]]);
  f.models[0].model.animation.clips[0].performance={kind:'audio',uri:'response.wav'};
  assert.deepEqual(findScene(f,{find:'response.wav'}).matches.map(r=>r.frames),[[48,60],[80,92]]);
  delete f.shots[1].actors[0].overlay;
  assert.deepEqual(findScene(f,{find:'line',kind:'clip'}).matches[0].frames,[44,109]);
  assert.equal(findScene(f,{find:'line',kind:'overlay'}).matches.length,0);
});

test('逐帧对照实际播放调度，覆盖分数帧率、首尾保持和跨循环边界',()=>{
  const f=film(),a=f.shots[1].actors[0];
  for(const fps of [12,24,30000/1001])for(const rate of [.25,1,2.5,15,48])
  for(const offset of [0,.13,.22,.25,1.99])for(const loop of [true,false])for(const end of [.88,2]){
    f.fps=fps;Object.assign(a,{offset,rate,loop,overlay:{start:.22,end}});
    const {animation}=actorModel(f,a),layer=animation.layers.at(-1),expected=[],actual=[];
    for(let i=0;i<a.end-a.start;i++){
      const time=actorTime(a,i/fps,animation.duration);
      if(layerPlacement(layer,animation.clips[0],time,animation.duration))expected.push(44+i);
    }
    let cursor=0;
    do{
      const result=findScene(f,{find:'line',kind:'overlay',cursor});
      for(const {frames:[from,to]} of result.matches)for(let i=from;i<to;i++)actual.push(i);
      cursor=result.next;
    }while(cursor!==undefined);
    assert.deepEqual(actual,expected,JSON.stringify({fps,rate,offset,loop,end}));
  }
});

test('整圈后继续从原始偏移触发叠加，不因浮点相减漏掉首帧',()=>{
  const actor={offset:.22,rate:1,loop:true};
  for(const n of [0,1,2,17,99])assert.equal(actorTime(actor,2*n,2),actor.offset);
  assert.equal(actorTime(actor,1.78,2),0);
});

test('广播帧率下真实尾帧与整圈分开，反放叠加从各自正确的一端取样',()=>{
  const m=blankProject('转身',400,400);
  m.rig.parameters.turn={min:-1,max:1};
  m.animation={duration:1,loop:true,tracks:{},clips:[
    {id:'turn',duration:1,tracks:{turn:[[0,-1],[.1,-1],[.9,1],[1,1]]}}
  ]};
  const f=newFilm(m,{fps:'30000/1001'}),shot=f.shots[0],actor=shot.actors[0];
  shot.frames=actor.end=31;
  Object.assign(actor,{clip:'turn',overlay:{rate:-1,offset:1}});
  const focus=rate=>{
    actor.rate=rate;
    return sceneBrief(checkFilm(f),{shot:0,actor:0,frame:30,parameters:['turn']}).focus;
  };
  const tail=focus(.999000999),start=focus(1000/1001);
  assert.equal(tail.time,30/f.fps*.999000999);
  assert.equal(tail.parameters.turn,-1);
  assert.equal(start.time,0);
  assert.equal(start.parameters.turn,1);
});

test('极短循环保留非零首步和末端偏移，十进制与分数帧率的整圈仍回到原入口',()=>{
  const a={offset:0,rate:1,loop:true};
  for(const d of [2**-40,.01,1,600]){
    a.offset=d/4;
    const step=d*1e-11;
    assert.equal(actorTime(a,0,d),a.offset);
    assert.equal(actorTime(a,step,d),a.offset+step);
    assert.equal(actorTime(a,d,d),a.offset);
    assert.ok(actorTime(a,d-a.offset-step,d)>.99*d);
    assert.equal(actorTime(a,d-a.offset,d),0);
    assert.ok(actorTime(a,d-a.offset+step,d)>0);
  }
  assert.equal(actorTime({...a,offset:.04,rate:.5},.6,.1),.04);
  const fps=24000/1001,rate=1000/1001;
  assert.equal(actorTime({...a,offset:.01,rate},777/fps,1/fps*rate),.01);
  // A late absolute clock must not widen the original outer limit.
  const late=.01+2e-12;
  assert.equal(actorTime({...a,offset:0},late,.01,10800),late%.01);
});

test('声音可按素材名或 ID 定位，跨幕总轨保留半开区间',()=>{
  const f=film();
  f.sounds=[{id:'bell',name:'应答.wav'}];
  f.shots[1].audio=[{sound:'bell',start:2,end:20}];
  f.music=[{sound:'bell',start:36,end:44}];
  const rows=findScene(f,{find:'应答',kind:'cue'}).matches;
  assert.deepEqual(rows.map(r=>r.frames),[[42,60],[36,44]]);
  assert.deepEqual(rows[1].shots,[0,1]);
  assert.equal(findScene(f,{find:'BELL',shot:0}).matches.length,1);
});

test('只改单句和入出点，其余字幕、转场、镜头与叠加保持不变',()=>{
  const base=film();
  const update=(...edits)=>composeScene({edits},structuredClone(base),()=>{});
  const next=update({shot:1,caption:1,text:'收到了。',shift:-2});
  const expected=structuredClone(base);
  expected.shots[1].captions[1]={start:16,end:33,text:'收到了。'};
  assert.deepEqual(next,expected);
  assert.deepEqual(sceneBrief(next,{shot:1,caption:1}).focus.frames,[56,73]);
  assert.equal(update({caption:0,remove:true}).captions.length,0);
  for(const bad of [{shift:-8},{start:-1},{shift:0,end:30},{text:'  '},{caption:8},{cue:0},{unknown:'x'}])
    assert.throws(()=>update({shot:1,caption:1,...bad}),{at:'edits[0]'});
  assert.deepEqual(base,film());
});

test('校样需要明确命中幕，指定演员的局部帧换算至整片，极短镜头去重',()=>{
  const f=film(),pick=focus=>shotProofFrames(f,focus,sceneBrief(f,focus).focus);
  assert.throws(()=>pick({find:'重逢'}),/唯一/);
  assert.throws(()=>pick({find:'巡夜猫'}),/唯一/);
  assert.throws(()=>pick({find:'空字'}),/匹配/);
  assert.deepEqual(pick({find:'重逢',shot:1}),[40,76,111]);
  assert.deepEqual(pick({shot:1,actor:0,frame:14}),[58]);
  const tiny=newFilm();tiny.shots[0].frames=1;
  assert.deepEqual(shotProofFrames(tiny),[0]);
  tiny.shots[0].frames=2;assert.deepEqual(shotProofFrames(tiny),[0,1]);
  for(const bad of [{find:''},{find:'x',kind:'invalid'},{find:'x',limit:0},{find:'x',cursor:-1},{caption:9}])
    assert.throws(()=>sceneBrief(f,bad),{at:'focus'});
});
