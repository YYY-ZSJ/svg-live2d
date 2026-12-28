import test from 'node:test';
import assert from 'node:assert/strict';
import {documentSession} from './model.mjs';
import {fox} from './example-fox.mjs';
import {poseEvaluator,sampleAuthoredMotion} from './motion-runtime.mjs';
import {createInstance,loadModel} from './web-runtime.mjs';
import {pendulumPreset,pendulumCommand,pendulumPresets} from './pendulum-presets.mjs';
import {drivingForces,planarSolver} from './pendulum-planar.mjs';

const hair=['hair1','hair2','hair3'];
const vector=p=>hair.map(id=>p[id]);
const near=(a,b,eps=1e-8)=>assert.ok(Math.abs(a-b)<eps,a+' ≠ '+b);
function rig(){
  const m=fox(),s=documentSession(m);
  const chain=pendulumPreset(m,{id:'locks',parameter:'yaw',outputs:hair});
  m.animation.tracks.yaw=[[0,0,'linear'],[.2,1],[.8,1,'linear'],[1,0],[4,0]];
  s.dispatch(pendulumCommand(m,chain));
  return {m,s,chain};
}
const sample=m=>{
  const evaluate=poseEvaluator(m);
  return time=>evaluate(sampleAuthoredMotion(m,time),{animation:true,time});
};

test('L06 · 发根到发梢急停、任意跳帧、120 Hz 时钟与实时连续循环',()=>{
  const {m}=rig(),at=sample(m),sdk=createInstance(loadModel(m));
  const reference=Array.from({length:481},(_,i)=>vector(at(i/120)));
  const half=hair.map((_,j)=>reference.findIndex(row=>row[j]>9));
  assert.ok(half[0]>0&&half[0]<half[1]&&half[1]<half[2]&&half[2]<60);
  assert.ok(reference[24][2]<0);
  for(let i=0;i<481;i++){
    const k=(i*283)%481;
    assert.deepEqual(vector(at(k/120)),reference[k]);
    at((k+.37)/120);
  }
  let worst=0;
  for(let i=0;i<=1440;i++){
    const pose=sdk.update(i?1/120:0).pose;
    for(const [j,id] of hair.entries())worst=Math.max(worst,Math.abs(pose[id]-reference[i%480][j]));
  }
  console.log({half,stop:reference[24],worst});
  assert.ok(worst<1e-6);
  sdk.dispose();
});

test('L06 · 风、重力、质量、位移、相对角与定长约束',()=>{
  const {m,chain}=rig(),p=m.rig.parameters;
  chain.inputs.push({parameter:'gaze',channel:'windY',gain:300},{parameter:'pitch',channel:'x',gain:55});
  chain.segments[1].channel='relative';chain.segments[2].channel='x';
  const solve=planarSolver(chain,p);
  let previous,maxStretch=0;
  for(let i=0;i<1200;i++){
    const a=drivingForces(chain,p,{pitch:Math.sin(i*.61),yaw:Math.cos(i*.3),gaze:i%2});
    assert.equal(a.windY,300*(i%2));
    const state=solve.step(previous,a,1/120);
    for(let j=1;j<state.length;j++){
      const tip=state[j],root=state[j-1],s=chain.segments[j-1];
      maxStretch=Math.max(maxStretch,Math.abs(Math.hypot(tip.x-root.x,tip.y-root.y)-s.length));
      assert.ok(Math.abs(tip.angle-root.angle)<=s.limit*Math.PI/180+1e-9);
    }
    const out={};solve.output(state,out,.05);
    near(out.hair2,(state[2].angle-state[1].angle)*180/Math.PI*.05);
    near(out.hair3,(state[3].x-state[2].x)*.05);
    previous=state;
  }
  console.log({maxStretch});assert.ok(maxStretch<1e-10);
  function still(mass,wind,gravity){
    chain.segments[0].mass=mass;chain.wind=wind;chain.gravity=gravity;
    const solver=planarSolver(chain,p),input=drivingForces(chain,p,{});
    let state;
    for(let i=0;i<480;i++)state=solver.step(state,input,1/120);
    return state[1].angle;
  }
  const base=still(1,[600,0],[0,980]);
  assert.ok(base<still(2,[600,0],[0,980])&&base<0);
  near(base,-still(1,[-600,0],[0,980]));
  assert.ok(still(1,[600,0],[0,2000])>base);
});

test('L06 · 预热和复位不改时间、不发事件，降帧插值和半步显示互不污染',()=>{
  const {m,chain,s}=rig(),events=[];
  chain.wind=[250,0];s.dispatch(pendulumCommand(m,chain));
  const ref=sample(m),sdk=createInstance(loadModel(m),{onEvent:e=>events.push(e)});
  assert.deepEqual(vector(sdk.observe().pose),vector(ref(0)));
  for(const t of [.001,.07,.131,.2,.4001,.58,.8,.87,1,1.71,2]){
    const live=sdk.update(t-sdk.elapsed).pose,p=ref(t);
    for(const id of hair)near(live[id],p[id],1e-7);
  }
  const before=sdk.elapsed,count=events.length;
  assert.deepEqual(vector(sdk.resetPhysics().pose),[0,0,0]);
  const heated=sdk.warmupPendulums(4);
  assert.ok(heated.pose.hair3<-.5);
  assert.equal(sdk.elapsed,before);assert.equal(events.length,count);
  assert.throws(()=>sdk.warmupPendulums(-1));assert.throws(()=>sdk.warmupPendulums(Infinity));
  sdk.dispose();
});

test('L06 · 五组部位预设、输出参数随事务创建及撤销、间接反馈拒绝',()=>{
  const {s,m,chain}=rig();
  for(const preset of Object.keys(pendulumPresets)){
    const c=pendulumPreset(m,{id:'other',preset,parameter:'pitch'});
    s.dispatch(pendulumCommand(m,c));
    assert.ok(Object.hasOwn(m.rig.parameters,c.segments.at(-1).output));
    assert.ok(Object.values(sample(m)(.9)).every(Number.isFinite));
    s.dispatch({op:'undo'});assert.equal(m.rig.pendulums.length,1);
    assert.ok(!Object.hasOwn(m.rig.parameters,c.segments[0].output));
  }
  s.dispatch({op:'param.set',id:'indirect',value:{min:-1,max:1}});
  s.dispatch({op:'driver.set',source:'hair3',target:'indirect',keys:[[-24,-1],[24,1]]});
  chain.inputs.push({parameter:'indirect',channel:'x',gain:1});
  assert.throws(()=>s.dispatch(pendulumCommand(m,chain)),/不可依赖/);
  chain.inputs.pop();chain.segments[0].mass=0;
  assert.throws(()=>s.dispatch(pendulumCommand(m,chain)),/二维摆链/);
  assert.equal(m.rig.pendulums[0].segments[0].mass,1);
});

test('L06 · 中间关节无输出，末段三路共用姿态、反相、参数改名和烘焙覆盖',()=>{
  const {m,s,chain}=rig(),before=sample(m);
  const last=chain.segments[2],middle=chain.segments[1];
  delete middle.output;middle.outputs=[];
  delete last.output;
  last.outputs=[{output:'hair3'},{output:'mirror',gain:-.5},{output:'shift',channel:'x',gain:.3}];
  s.dispatch(pendulumCommand(m,chain));
  s.dispatch({op:'param.rename',map:{mirror:'镜面'}});
  const at=sample(m);
  for(let i=0;i<481;i++){
    const t=i/120,p=at(t);
    near(p.hair3,before(t).hair3);near(p['镜面'],-.5*p.hair3);
    near(p.shift,-.3*last.length*Math.sin(p.hair3*Math.PI/180));
  }
  s.dispatch({op:'motion-clip',id:'bake',duration:1,baked:true,tracks:{'镜面':[[0,2],[1,4]]}});
  s.dispatch({op:'motion-layer',id:'sample',clip:'bake',start:0,end:1});
  near(sample(m)(.5)['镜面'],3);
  near(sample(m)(.5).hair3,at(.5).hair3);
  const broken=structuredClone(chain);
  broken.segments.at(-1).outputs[1].output='hair1';
  assert.throws(()=>pendulumCommand(m,broken),/重复输出/);
  broken.segments.forEach(r=>{delete r.output;r.outputs=[];});
  assert.throws(()=>s.dispatch(pendulumCommand(m,broken)),/至少需要一项输出/);
});
