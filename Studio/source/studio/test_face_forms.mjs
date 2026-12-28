import test from 'node:test';
import assert from 'node:assert/strict';
import {documentSession} from './model.mjs';
import {blankProject} from './project-settings.mjs';
import {at,mul,rotate,rad,unit} from './geometry.mjs';
import {jawAreaBound} from './face-jaw.mjs';
import {faceCandidates} from './face-parts-panel.mjs';
import {lantern} from './example-lantern.mjs';
import {buildKeyform,triangleArea,regularCage} from './keyforms.mjs';
import {faceParts,facePlan} from './face-forms.mjs';

function scene(withJaw=false){
  const m=blankProject('正面分层',400,400);
  const parts=[],measure=new Map(),face=['g',{id:'face'}];
  function add(target,role,matrix,center,ancestors=['face']){
    parts.push({target,role,depth:faceParts[role].depth});
    measure.set(target,{center,size:role==='face'?[200,180]:[32,24],localToRoot:matrix,ancestors});
    if(role!=='face')face.push(['ellipse',{id:target,cx:String(center[0]),cy:String(center[1]),rx:'16',ry:'12'}]);
  }
  add('face','face',unit,[200,200],[]);
  for(const [i,x] of [155,245].entries()){
    const root=mul([i?-1:1,0,0,.73,x,188],rotate([0,0],13));
    add('eye'+i,'eye',root,[0,0]);
  }
  add('nose','nose',unit,[200,212]);add('ears','ear',unit,[289,207]);
  if(withJaw){
    face.push(['path',{id:'jaw',d:'M100 110H300V290H100Z'}]);
    const bounds=[100,110,200,180];
    measure.set('jaw',{center:[200,200],size:[200,180],localToRoot:unit,ancestors:['face'],bounds});
    parts.push({target:'jaw',role:'jaw',depth:faceParts.jaw.depth});
  }
  m.source.svg.push(face);
  const s=documentSession(m);
  return {m,parts,measure,s,plan:options=>facePlan(m,parts,measure,options)};
}
const single=(m,target)=>m.rig.forms.find(f=>f.target===target);
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-8,a+' ≠ '+b);

test('五官视差 · 镜像、旋转和非等比坐标下的双眼，扣除父组位移，视差符合独立投影',()=>{
  const {m,s,measure,plan}=scene();
  s.dispatch(plan().command);
  const head=buildKeyform(single(m,'face'));
  for(const f of m.rig.forms)assert.equal(f.keys.length,9);
  for(const [yaw,pitch] of [[0,0],[1,0],[-1,0],[0,1],[0,-1]]){
    const pose={yaw,pitch},samples={};
    for(const target of ['eye0','eye1','nose','ears']){
      const {center,localToRoot}=measure.get(target);
      const sample=buildKeyform(single(m,target))(pose);
      const actual=at(mul(head(pose).matrix,mul(localToRoot,sample.matrix)),center);
      const [x,y]=at(localToRoot,center).map(n=>n-200);
      const angle=rad(yaw*24),tilt=rad(pitch*-15),z=single(m,target).face.depth*100;
      const depth=Math.cos(angle)*z-Math.sin(angle)*x;
      const k=800/(800-Math.sin(tilt)*y-Math.cos(tilt)*depth+z);
      near(actual[0],200+k*(Math.cos(angle)*x+Math.sin(angle)*z));
      near(actual[1],200+k*(Math.cos(tilt)*y-Math.sin(tilt)*depth));
      samples[target]=sample;
      if(!yaw&&!pitch)assert.deepEqual(sample.matrix,unit);
    }
    if(yaw)assert.ok(yaw*(samples.eye0.scale[0]-samples.eye1.scale[0])>0);
  }
  const before=structuredClone(m.rig.forms);
  s.dispatch({op:'undo'});assert.deepEqual(m.rig.parameters,{});assert.ok(!m.rig.forms);
  s.dispatch({op:'redo'});assert.deepEqual(m.rig.forms,before);
});

test('五官视差 · 每 0.5% 扫描经过九宫格，重新生成保留手修、锁定和原有参数',()=>{
  const {m,s,plan}=scene();
  s.dispatch({op:'param.set',id:'yaw',value:{label:'非对称',min:-30,max:42,default:2}});
  s.dispatch(plan().command);
  const f=single(m,'nose'),sample=buildKeyform(f);
  for(const pitch of [-1,-.2,0,.5,1]){
    let prev;
    for(let i=-200;i<=200;i++){
      const {matrix:g}=sample({yaw:2+(i<0?32:40)*i/200,pitch}),point=at(g,f.pivot);
      assert.ok(g[0]*g[3]-g[1]*g[2]>.6);
      if(prev){
        assert.ok(point[0]>prev[0]);
        assert.ok(Math.hypot(...point.map((n,j)=>n-prev[j]))<.3);
      }
      prev=point;
    }
  }
  const get=(x,y)=>single(m,'nose').keys.find(k=>k.at[0]===x&&k.at[1]===y);
  s.dispatch({op:'form.key',id:f.id,at:[42,1],value:{move:[26,8]}});
  s.dispatch({op:'form.corners',id:f.id,lock:[[-30,-1]]});
  const lock=get(-30,-1),axis=get(42,0);
  const changed=plan({horizontal:18,vertical:11});
  assert.equal(changed.report.find(r=>r.target==='nose').kept,2);
  s.dispatch(changed.command);
  assert.deepEqual(get(-30,-1),lock);assert.deepEqual(get(42,1).value,{move:[26,8]});
  assert.notDeepEqual(get(42,0).value,axis.value);
  assert.equal(m.rig.parameters.yaw.label,'非对称');
  documentSession(JSON.parse(JSON.stringify(m)));
});

test('五官视差 · 拒绝同轴叠加、缺层、同名冲突和单向轴，旧工程和来源不改',()=>{
  const {m,s,parts,measure,plan}=scene(),before=structuredClone(m);
  assert.throws(()=>facePlan(m,parts.slice(1),measure),/脸廓/);
  assert.throws(()=>facePlan(m,[...parts,parts[0]],measure),/重复/);
  assert.throws(()=>plan({pitch:'yaw'}),/两个不同/);
  assert.throws(()=>plan({horizontal:90}),/角度/);
  assert.deepEqual(before,m);
  s.dispatch(plan().command);
  const orig=structuredClone(m);
  assert.throws(()=>plan({group:'other'}),/同轴/);
  assert.throws(()=>facePlan(m,parts.slice(0,-1),measure),/移除/);
  assert.throws(()=>plan({yaw:'custom'}),/参数轴/);
  assert.deepEqual(orig,m);
  s.dispatch({op:'undo'});s.dispatch({op:'param.set',id:'yaw',value:{min:0,max:1}});
  assert.throws(()=>plan(),/中间/);
});

test('命名建议 · 同部位嵌套只选外层，跳过非绘图区，接受 PSD 名称和左右标记',()=>{
  const tree=['svg',{},['defs',{},['g',{id:'eye'}]],['g',{id:'head'},
    ['g',{id:'face'},['g',{id:'psd-005','data-layer-name':'左眼组'}],['path',{id:'eye-shadow'}],
    ['g',{id:'Right_Eye'},['ellipse',{id:'eyes'}]]]]];
  const guess=faceCandidates(tree).filter(p=>p.role).map(p=>[p.target,p.role]);
  assert.deepEqual(guess,[['head','face'],['psd-005','eye'],['Right_Eye','eye']]);
  const actor=lantern();
  assert.equal(faceCandidates(actor.source.svg).filter(p=>p.role).length,16);
});

test('下颌 · 复用网格和蒙皮，连续 10,201 姿态不翻面，手修仍可拒绝危险重算',()=>{
  const {m,s,measure,plan}=scene(true),mesh=regularCage(...measure.get('jaw').bounds,6,6);
  s.dispatch({op:'skin.set',value:{id:'chin',target:'jaw',mesh,foldGuard:{pins:[0,1,2]}}});
  const old=structuredClone(m.rig.skins),{command,report}=plan(),ratio=report.find(r=>r.target==='jaw').bound;
  s.dispatch(command);
  assert.deepEqual(old,m.rig.skins);
  assert.ok(ratio>.6);
  const f=single(m,'jaw'),sample=buildKeyform(f);
  let min=Infinity;
  const area=(v,[a,b,c])=>triangleArea(v[a],v[b],v[c]);
  for(let i=-50;i<=50;i++)for(let j=-50;j<=50;j++){
    const pose={yaw:i/50,pitch:j/50},nodes=structuredClone(mesh.vertices);
    sample(pose,nodes);
    assert.deepEqual(nodes[0],mesh.vertices[0]);
    for(const tri of mesh.triangles)min=Math.min(min,area(nodes,tri)/area(mesh.vertices,tri));
  }
  assert.ok(min+1e-12>=ratio&&min<1);
  const shape=mesh.vertices.map(()=>[0,0]);shape[0]=[400,0];
  s.dispatch({op:'form.key',id:f.id,at:[1,1],value:{offsets:shape}});
  assert.ok(jawAreaBound(mesh,single(m,'jaw'))<=0);
  assert.throws(()=>plan(),/正面积/);
  s.dispatch({op:'undo'});assert.deepEqual(m.rig.skins,old);
  console.log({minimum:min,bound:ratio});
});
