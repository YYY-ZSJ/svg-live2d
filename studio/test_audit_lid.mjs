import test from 'node:test';
import assert from 'node:assert/strict';
import {indexTree} from './document-read.mjs';
import {watchPlan,watchSummary} from './audit-visibility.mjs';
import {lidReading,bindLids} from './audit-lid.mjs';
import {readIssues} from './ai-issues.mjs';
import {auditScript} from './ai-review.mjs';
import {blankProject} from './project-settings.mjs';

const svg=['svg',{},['g',{id:'left',transform:'scale(-1 1)'},
  ['path',{id:'upper'}],['g',{id:'alt'},['path',{id:'tip'}]]],
  ['path',{id:'front'}],['path',{id:'second'}]];
const eye={parameter:'blink',closedAnchors:[[0,1,2],[5,0,3],[10,1,2]],members:{upper:['upper']}};
const model={rig:{eyes:[eye]},source:{svg}},index=indexTree(svg);
const lid={minScale:.3,visible:6,backup:['alt']};
const plan={ids:['upper'],lid};

test('帧号对齐影片时钟，支持单帧、分数帧率和范围内额外的作者键',()=>{
  const m=blankProject('对齐',32,32);
  m.animation.duration=10;
  const make=(frames,fps=60,extra={})=>auditScript(m,{frames,fps,...extra}).times;
  for(const fps of [60,60000/1001]){
    const ticks=make([398,412],fps);
    assert.deepEqual(ticks,Array.from({length:15},(_,i)=>(398+i)/fps));
    assert.deepEqual(make([406,406],fps),[406/fps]);
  }
  m.rig.parameters.blink={min:0,max:1,default:0};
  m.animation.tracks.blink=[[6.709,.6],[6.77,.5]];
  const withKeys=make([398,412]);
  assert.ok(withKeys.includes(6.709)&&withKeys.includes(6.77)&&withKeys.includes(406/60));
  for(const frames of [[],[-1,0],[1,0],[0,601],[.5,4],[1,2,3],'1',null])
    assert.throws(()=>make(frames),{at:'audit.frames'});
  for(const args of [{from:0},{to:.1},{fps:null},{fps:0},{fps:241}])
    assert.throws(()=>make([0,1],60,args),{at:'audit.frames'});
});

test('上睫和闭睫逐层配对，拒绝非眼窗、同片、嵌套和前景误用',()=>{
  assert.equal(watchPlan(plan,index,model),plan);
  for(const [changes,field] of [
    [{lid:null},'lid'],[{lid:{}},'lid.minScale'],[{lid:{minScale:1.01}},'lid.minScale'],
    [{lid:{...lid,visible:0}},'lid.visible'],[{lid:{...lid,other:3}},'lid.other'],
    [{lid:{...lid,backup:[]}},'lid.backup'],[{ids:['second']},'ids[0]'],
    ...['missing','upper','left'].map(name=>[{lid:{...lid,backup:[name]}},'lid.backup[0]']),
    [{front:'tip'},'lid.backup[0]'],[{front:'alt'},'lid.backup[0]']
  ])assert.throws(()=>watchPlan({...plan,...changes},index,model),{at:'audit.watch.'+field});
});

const [probe]=bindLids(plan,index,model);
const sample=(blink,pixels,backupPixels,coverage)=>lidReading(lid,probe,{blink},{id:'upper',pixels},{backupPixels,coverage});
test('镜像父层不改变眼窗符号，接力时以同时去除两条线的像素为准',()=>{
  assert.equal(sample(0,20,0,20).lid.scale,1);
  assert.equal(sample(.38,10,0,10).issue.code,'lid-thin');
  assert.equal(sample(.38,10,6,10).issue,undefined);
  assert.equal(sample(1,6,20,20).issue.code,'lid-flip');
  assert.equal(sample(1,5,20,20).issue,undefined);
  assert.equal(sample(1,0,0,6).issue,undefined);
  const gap=sample(1,0,0,5).issue;
  assert.equal(gap.code,'lid-gap');
  assert.equal(gap.error,1);
  assert.equal(gap.unit,'px');
  assert.throws(()=>sample(undefined,1,2,3),/眼窗参数/);
});

test('按接力覆盖最弱时刻定位，未指定接替片时单列无法测量的时刻',()=>{
  const frames=[[0,15,0,15],[.38,10,6,12],[1,0,0,14]].map(([b,n,k,c],i)=>({
    time:i/4,issues:[],pose:{blink:b},watch:[{id:'upper',pixels:n,lid:sample(b,n,k,c).lid}]
  }));
  const size={width:160,height:90},watch=watchSummary(plan,frames,size);
  const {items:[row]}=watch;
  assert.equal(row.time,.5);
  assert.equal(row.lid.coverageTime,.25);
  assert.equal(row.lid.scaleTime,.25);
  const result=readIssues({watch,frames,passed:true,summary:[]},{kind:'watch',id:'upper',at:'peak',params:['blink']});
  assert.equal(result.pose.blink,.38);
  for(const f of frames)delete f.watch[0].lid.backup;
  const single=watchSummary({...plan,lid:{minScale:.3,visible:6}},frames,size);
  assert.equal(single.items[0].lid.unverified,1);
  assert.equal(single.items[0].lid.coverage,undefined);
});
