import test from 'node:test';
import assert from 'node:assert/strict';
import {fileURLToPath} from 'node:url';
import {aiGuide} from './ai-guide.mjs';
import {findItems} from './ai-query.mjs';
import {prepareEdit} from './ai-task.mjs';
import {readSource} from './face-plan.mjs';
import {documentSession} from './model.mjs';
import {bindOutline} from './outline-forms.mjs';
import {pathSegments} from './path-data.mjs';
import {blankProject} from './project-settings.mjs';
import {batchIssue} from './batch-atlas.mjs';

const path='m5 5 c4 1 7 3 10 0 s6 2 12 0 h10 v9 z';
function ink(){
  const m=blankProject('轮廓编辑',180,180);
  m.source.svg.push(['g',{id:'part',transform:'translate(90 12) scale(-2 3)'},['path',{id:'ink',d:path}]]);
  return documentSession(m);
}
const handles={region:[65,28,8,10],counts:[2],by:[-4,6],kind:'handle'};
const edit=(s,key={},options={})=>documentSession(prepareEdit(s,{paint:[{id:'ink',points:{
  ...handles,key:{parameter:'rise',at:1,...key},...options}}]}).draft.model);
const bound=s=>bindOutline(s.index.get('ink')[1].d,s.model.rig.outlines);

test('按原稿框选两个图层的五个柄，参数归零和首次撤销都恢复原稿，重开不丢帧',async()=>{
  const {outline}=await aiGuide('svg','outline');
  const m=readSource(fileURLToPath(new URL('examples/face-plan.svg',import.meta.url)));
  const s=documentSession(m),before=structuredClone(m);
  const {command,draft}=prepareEdit(s,outline.do);
  assert.deepEqual(m,before);
  s.dispatch(command);
  assert.deepEqual(m,draft.model);
  assert.deepEqual(m.source,before.source);
  const back=documentSession(JSON.parse(JSON.stringify(m)));
  const q=pose=>findItems(back.model,{...outline.find,points:{...outline.find.points,pose}}).items;
  const zero=q({lid:0});
  assert.deepEqual(zero.map(r=>r.pointCount),[2,3]);
  for(const lid of [1,.625,0,.125,.5]){
    const reading=q({lid});
    for(const [i,r] of reading.entries()){
      assert.equal(r.pointCount,zero[i].pointCount);
      r.points.forEach((p,j)=>{
        const [id,segment,role,x,y]=zero[i].points[j];
        assert.deepEqual(p,[id,segment,role,x,y+8*lid]);
      });
    }
  }
  assert.equal(batchIssue(m),undefined);
  back.dispatch({op:'undo'});
  assert.deepEqual(back.model.rig,before.rig);
  back.dispatch({op:'redo'});
  assert.deepEqual(back.model.rig,m.rig);
  assert.throws(()=>s.dispatch(command),/版本冲突/);
  assert.throws(()=>q({wrong:0}),/参数超出范围/);
});

test('镜像、非等比缩放与隐式控制柄独立，补中键只改所选手柄，重复求值无漂移',()=>{
  const source=ink(),s=edit(source,{create:true});
  const original=pathSegments(path);
  const draw=bound(s);
  assert.equal(draw({rise:0}),path);
  for(let i=0;i<=64;i++){
    const rise=i/64,p=pathSegments(draw({rise}));
    for(const name of ['c1','c2'])assert.deepEqual(p[1][name],original[1][name].map(v=>v+2*rise));
    assert.deepEqual(p[2].c1,original[2].c1);
    assert.deepEqual(p[2].end,original[2].end);
    assert.deepEqual(p[5].end,original[5].end);
  }
  assert.equal(draw({rise:0}),path);
  const one={region:[71,29,2,2],counts:[1],by:[4,-6]};
  const mid=edit(s,{at:.5},one);
  const p=pathSegments(bound(mid)({rise:.5}));
  assert.deepEqual(p[1].c1,[7,4]);
  assert.deepEqual(p[1].c2,[13,9]);
  assert.deepEqual(mid.model.rig.outlines[0].axes[0].keys,[0,.5,1]);
  const redone=edit(mid,{at:.5},{...one,by:[0,0]});
  assert.deepEqual(pathSegments(bound(redone)({rise:.5}))[1].c1,[9,6]);
  assert.deepEqual(pathSegments(bound(redone)({rise:1}))[1].c1,[11,8]);
  const both=edit(redone,{parameter:'fall',create:true},{...one,by:[4,-6]});
  assert.equal(pathSegments(bound(both)({rise:1,fall:1}))[1].c1[1],6);
});

test('坏段序、过期点、缺轴、重复建轴和越界均拒绝，解除后允许改拓扑',()=>{
  const base=ink(),s=edit(base,{create:true});
  assert.throws(()=>edit(base),/缺少参数/);
  assert.throws(()=>edit(s,{create:true}),/已存在/);
  for(const at of [null,0,2])assert.throws(()=>edit(s,{at}),/非默认值/);
  const c={op:'attr',id:'ink',name:'d',value:'M0 0L4 4'};
  const original=structuredClone(s.model);
  assert.throws(()=>s.dispatch(c),/轮廓段序/);
  const f=original.rig.outlines[0];
  for(const refs of [[[1,'wrong']],[[1,'end'],[1,'end']],[[5,'end']],[[99,'c2']]])
    assert.throws(()=>s.dispatch({op:'outline.set',value:{...f,refs}}),/轮廓点/);
  assert.throws(()=>s.dispatch({op:'outline.key',id:f.id,at:[1],value:{offsets:[[0,0]]}}),/位移/);
  assert.deepEqual(s.model,original);
  s.dispatch({op:'batch',commands:[{op:'outline.remove',id:f.id},c]});
  assert.equal(s.index.get('ink')[1].d,c.value);
});

test('参数改名后按当前名字返修，沿用原条目。旧参数名字可再次使用',()=>{
  const s=edit(ink(),{create:true}).model;
  const session=documentSession(s),id=s.rig.outlines[0].id;
  session.dispatch({op:'param.rename',map:{rise:'抬起'}});
  const adjusted=edit(session,{parameter:'抬起'},{by:[-6,9]});
  assert.equal(adjusted.model.rig.outlines.length,1);
  assert.equal(adjusted.model.rig.outlines[0].id,id);
  assert.deepEqual(pathSegments(bound(adjusted)({抬起:1}))[1].c1,[12,9]);
  const another=edit(adjusted,{create:true});
  assert.equal(another.model.rig.outlines.length,2);
  assert.notEqual(another.model.rig.outlines[1].id,id);
  assert.deepEqual(pathSegments(bound(another)({抬起:1,rise:1}))[1].c1,[14,11]);
});

test('同一条复合路径只重写动笔和后继，保留其他相对段，跨 Z 的隐含起点独立',()=>{
  const d='m12.0 13.50 l.15 2 v8 h7 z m30 2 q2.5 3 .8 1 t1.6 .5 z m26 24 7 1 l1 7 z';
  const source=pathSegments(d);
  const form={id:'arc',target:'ink',refs:[[5,'end'],[6,'q']],axes:[{parameter:'lift',keys:[0,1]}],
    keys:[{at:[1],value:{offsets:[[3,-2],[0,-6]]}}]};
  const draw=bindOutline(d,[form]);
  for(const lift of [1,.25,0,.375,1,0]){
    const text=draw({lift}),p=pathSegments(text);
    if(lift===0)assert.equal(text,d);
    assert.ok(text.startsWith('m12.0 13.50 l.15 2 v8 h7 z'));
    assert.deepEqual(p[5].end,[42+3*lift,15.5-2*lift]);
    assert.deepEqual(p[6].q,[44.5,18.5-6*lift]);
    assert.deepEqual(p[7].q,source[7].q);
    assert.deepEqual(p[8].end,p[5].end);
    assert.deepEqual(p.slice(9).map(s=>s.end),source.slice(9).map(s=>s.end));
  }
});

test('相对位移精度不足时局部切换为绝对值，后续 H、V 与端点都不漂',()=>{
  const d='M1 2 l1 1 h1 v1';
  const form={refs:[[0,'end']],axes:[{parameter:'far',keys:[0,1]}],
    keys:[{at:[1],value:{offsets:[[1e18,-1e18]]}}]};
  const draw=bindOutline(d,[form]);
  assert.deepEqual(pathSegments(draw({far:1})).map(s=>s.end),[[1e18,-1e18],[2,3],[3,3],[3,4]]);
  assert.equal(draw({far:0}),d);
});
