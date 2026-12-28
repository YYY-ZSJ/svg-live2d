import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,mkdtempSync,rmSync,existsSync} from 'node:fs';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {spawnSync} from 'node:child_process';
import {blankProject} from './project-settings.mjs';
import {newFilm,checkFilm,totalFrames} from './scene-model.mjs';
import {scenePick,scenePickTable} from './scene-pick.mjs';
import {scenePlan} from './scene-plan.mjs';
import {shotProofFrames} from './scene-sheet.mjs';

const near=(a,b,tol=1e-9)=>assert.ok(Math.abs(a-b)<tol,a+' ≠ '+b);
const point=(a,b,tol)=>a.forEach((v,i)=>near(v,b[i],tol));
function scene({width=100,height=80,fps=10}={}){
  const m=blankProject('空画布',100,80);
  m.view=[34,-15,100,80];m.source.svg[1].viewBox=m.view.join(' ');
  m.animation={duration:2,loop:true,tracks:{},clips:[{id:'turn',duration:.5,tracks:{}}]};
  const f=newFilm(m,{width,height,fps});
  f.shots[0].actors[0].keys[0][1].scale=1;
  return checkFilm(f);
}
const sample=(film,q)=>scenePick(film,{frame:0,points:[[50,40]],...q}).samples[0];

test('L09 定位 · 像素中心、缩略画幅、画布偏移、右开边缘与空白候选',()=>{
  const f=scene(),before=structuredClone(f);
  const [a,b,c,d]=scenePick(f,{frame:0,pixels:[50,40],points:[[0,0],[49,39],[50,39],[-1,0]]}).samples;
  assert.equal(a.state,'candidates');
  assert.deepEqual(a.stage,[1,1]);assert.deepEqual(a.candidates[0].point,[35,-14]);
  assert.deepEqual(b.candidates[0].point,[133,64]);
  assert.equal(c.state,'outside');assert.equal(d.state,'outside');
  assert.deepEqual(sample(f,{points:[[0,0]]}).candidates[0].point,[34,-15]);
  assert.equal(sample(f,{points:[[100,1]]}).state,'outside');
  assert.deepEqual(f,before);
  const actor=f.shots[0].actors[0];
  actor.keys[0][1].x=40;
  assert.equal(sample(f,{points:[[90,40]]}).state,'empty');
  actor.mirror=true;
  assert.deepEqual(sample(f,{points:[[90,40]]}).candidates[0].point,[34,25]);
});

function rotate([x,y],deg){
  const a=Math.PI*deg/180,c=Math.cos(a),s=Math.sin(a);
  return [c*x-s*y,s*x+c*y];
}
const pose=(x,y,angle,scale,opacity)=>({x,y,angle,scale,opacity});

test('L09 定位 · 镜像演员与旋转推镜各自插值，独立前推后反查相同 SVG 坐标',t=>{
  const f=scene({width:400,height:220}),shot=f.shots[0],actor=shot.actors[0];
  shot.camera=[[0,pose(180,80,-25,.9,.4),'linear'],[18,pose(225,120,32,1.25,.94)]];
  actor.start=2;actor.end=19;actor.mirror=true;
  actor.keys=[[0,pose(210,110,15,.85,.8),'linear'],[16,pose(205,105,-39,1.15,.65)]];
  const before=structuredClone(checkFilm(f));
  let max=0,count=0;
  for(let frame=2;frame<=18;frame++){
    const a=(frame-2)/16,b=frame/18,size=.85+.3*a,zoom=.9+.35*b;
    const x=210-5*a-(180+45*b),y=110-5*a-(80+40*b);
    const probes=[[42,-10],[84,25],[126,58]];
    const points=probes.map(([u,v])=>{
      const [dx,dy]=rotate([(84-u)*size,(v-25)*size],15-54*a);
      const [px,py]=rotate([x+dx,y+dy],25-57*b);
      return [200+zoom*px,110+zoom*py];
    });
    const r=scenePick(f,{frame,points});
    for(const [i,s] of r.samples.entries()){
      const c=s.candidates[0];
      assert.equal(c.local,frame-2);
      near(c.weight,(.8-.15*a)*(.4+.54*b));
      max=Math.max(max,Math.hypot(c.point[0]-probes[i][0],c.point[1]-probes[i][1]));
      count++;
    }
  }
  assert.ok(max<1e-9);
  assert.deepEqual(f,before);
  for(const frame of [0,1,19])assert.equal(sample(f,{frame}).state,'empty');
  shot.camera=[[0,pose(200,110,0,.0001,1)]];
  actor.keys=[[0,pose(200,110,0,.0001,1)]];
  point(sample(f,{frame:2,points:[[200,110]]}).candidates[0].point,[84,25],1e-5);
  t.diagnostic(JSON.stringify({points:count,max}));
});

test('L09 定位 · 叠化双幕各走自己的时钟，向左和向右划入只取切边所属一侧',()=>{
  const f=scene(),second=structuredClone(f.shots[0]);
  second.transition={kind:'dissolve',frames:4};second.name='转入';
  f.shots.push(second);
  const hit=sample(checkFilm(f),{frame:17});
  assert.deepEqual(hit.candidates.map(c=>[c.shot,c.actor,c.local,c.time,c.weight]),
    [[1,0,1,.1,.375],[0,0,17,1.7,.625]]);
  for(const [kind,edge] of [['wipe-left',63],['wipe-right',38]]){
    second.transition.kind=kind;
    const r=scenePick(f,{frame:17,points:[[edge-.01,40],[edge,40]]});
    assert.deepEqual(r.samples.map(s=>s.total),[1,1]);
    assert.deepEqual(r.samples.map(s=>s.candidates[0].shot),kind==='wipe-left'?[0,1]:[1,0]);
  }
  second.camera[0][1].opacity=0;
  assert.equal(sample(f,{frame:19,points:[[10,40]]}).total,0);
});

test('L09 定位 · 角色循环、叠加倒放跨圈、淡入、窗口外和独立片段尾帧',()=>{
  const f=scene(),a=f.shots[0].actors[0];
  Object.assign(a,{start:2,rate:2,offset:.1,clip:'turn',overlay:{
    start:.2,end:1.5,offset:.35,rate:-1.5,loop:true,weight:.8,fadeIn:.4}});
  const at=frame=>sample(f,{frame}).candidates[0];
  const loop=at(14);
  assert.equal(loop.mode,'overlay');assert.equal(loop.clip,'turn');
  near(loop.time,.5);near(loop.clipTime,.4);near(loop.clipWeight,.6);
  assert.equal(at(2).clipWeight,0);assert.equal(at(2).clipTime,undefined);
  assert.equal(at(10).clipWeight,0);
  delete a.overlay;
  assert.equal(at(14).mode,'clip');near(at(14).clipTime,.0);
  a.loop=false;
  assert.equal(at(14).time,.5);assert.equal(at(14).clipTime,.5);
  a.clip='';
  assert.equal(at(14).mode,'master');assert.equal(at(14).time,2);
});

test('L09 定位 · 前排优先，零透明演员跳过，分页不重复，秒数不漂到上一帧',()=>{
  const f=scene({fps:'24000/1001'}),shot=f.shots[0];
  shot.actors=Array.from({length:9},()=>structuredClone(shot.actors[0]));
  shot.actors[7].keys[0][1].opacity=0;
  const hit=sample(f,{});
  assert.equal(hit.total,8);assert.equal(hit.next,4);
  assert.deepEqual(hit.candidates.map(c=>c.actor),[8,6,5,4]);
  assert.deepEqual(sample(f,{cursor:4}).candidates.map(c=>c.actor),[3,2,1,0]);
  for(let i=0;i<totalFrames(f);i++){
    const q={points:[[50,40]],limit:1};
    assert.equal(scenePick(f,{...q,frame:[i,'24000/1001']}).absolute,i);
    assert.equal(scenePick(f,{...q,at:i/f.fps}).absolute,i);
    assert.equal(scenePick(f,{...q,time:(i+.999)/f.fps}).absolute,i);
  }
  assert.equal(scenePick(f,{points:[[50,40]],frame:[1,12]}).absolute,1);
});

test('L09 定位 · 影片工程反查与 stdin 命令一致，校样用绝对帧，错误不落盘',t=>{
  const dir=mkdtempSync(path.join(tmpdir(),'scene-pick-'));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  const file=n=>path.join(dir,n),here=n=>fileURLToPath(new URL(n,import.meta.url));
  scenePlan(here('examples/scene-plan.json'),file('reply.scene.json'));
  const movie=JSON.parse(readFileSync(file('reply.scene.json'))),focus={pick:{
    frame:88,pixels:[1280,720],points:[[888,360],[291,360],[8,9]]}};
  const plan={source:'reply.scene.json',focus};
  const run=spawnSync(process.execPath,[here('cli.mjs'),'scene-plan','-'],{input:JSON.stringify(plan),cwd:dir,encoding:'utf8'});
  assert.equal(run.status,0,run.stderr);
  const detail=JSON.parse(run.stdout).focus;
  assert.equal(detail.geometry,true);assert.equal(detail.absolute,88);
  assert.deepEqual(detail,JSON.parse(JSON.stringify(scenePick(movie,focus.pick))));
  const [b,a,empty]=detail.samples;
  const c=b.candidates[0];
  assert.equal(c.model,'b');assert.equal(c.clip,'dialogue');assert.equal(c.local,40);
  near(c.time,40/24);near(c.clipTime,40/24-.2);
  point(c.point,[390-.5/.84,365+.5/.84]);
  assert.deepEqual(a.candidates[0].point,[128.25,128.25]);assert.equal(empty.total,0);
  assert.deepEqual(shotProofFrames(movie,focus,detail),[88]);
  const entry=file('check.json'),out=file('out.json');
  for(const bad of [{frame:120},{at:5,frame:1},{pixels:[1,-1]},{points:[[1,.4]]},{points:[]},
    {frame:[0,0]},{frame:-1},{limit:9},{cursor:-1},{hit:1},{extra:1},{points:Array(25).fill([1,2])}]){
    writeFileSync(entry,JSON.stringify({...plan,focus:{pick:{...focus.pick,...bad}}}));
    assert.throws(()=>scenePlan(entry,out),e=>e.at==='focus.pick');
    assert.ok(!existsSync(out));
  }
});

test('L09 定位 · 多点简表共享每幕的演员时钟，保留分页、画外点和重合候选',()=>{
  const f=scene(),second=structuredClone(f.shots[0]);
  second.transition={kind:'dissolve',frames:4};
  for(const shot of [f.shots[0],second])shot.actors.push(structuredClone(shot.actors[0]));
  f.shots.push(second);
  const q={frame:17,pixels:[252,132],points:[[1,1],[127,64],[252,0],[127,64]],cursor:1,limit:2};
  const full=scenePick(checkFilm(f),q);
  const {actors,rows,pickCols,...rest}=scenePickTable(full);
  assert.deepEqual(pickCols,['ref','point']);
  assert.deepEqual(actors.map(a=>[a.shot,a.actor,a.local]),[[1,0,1],[0,1,17]]);
  assert.deepEqual(rest.passes,full.passes);
  assert.deepEqual(rows.map(([point,stage,state,total,next,picks])=>({
    point,stage,state,total,...next!==null?{next}:{},
    candidates:picks.map(([ref,point])=>({...actors[ref],point}))
  })),full.samples);
  assert.throws(()=>scenePick(f,{...q,detail:true}),/detail/);
});

test('L09 像素比较 · 仅按需启用，画幅上限按实际超采样计',()=>{
  const film=scene(),q={frame:1,points:[[10,5]]};
  const defaults=scenePick(film,q);
  assert.equal('impact' in defaults,false);
  assert.deepEqual(defaults,scenePick(film,{...q,impact:false}));
  assert.deepEqual(scenePick(film,{...q,impact:true}).impact,{supersample:1,transparent:false});
  for(const impact of [null,0,1,'true',[],{bleed:1},{transparent:1},{supersample:3}])
    assert.throws(()=>scenePick(film,{...q,impact}));
  assert.throws(()=>scenePick({...film,width:4800},{...q,impact:{supersample:4}}),/上限/);
});
