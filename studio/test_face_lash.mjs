import assert from 'node:assert/strict';
import test from 'node:test';
import {runAI} from './ai-cli.mjs';
import {readSource} from './face-plan.mjs';
import {fileURLToPath} from 'node:url';
import {blankProject} from './project-settings.mjs';
import {documentSession} from './model.mjs';
import {prepareEdit} from './ai-task.mjs';
import {indexTree} from './document-read.mjs';
import {bindOutline} from './outline-forms.mjs';
import {pathSegments,pointList} from './path-data.mjs';

function eyes(){
  const source=blankProject('双眼',260,140);
  source.source.svg.push(
    ['g',{id:'eyeL',transform:'translate(56 54) scale(-.9 1.2)'},
      ['ellipse',{id:'whiteL',cx:'0',cy:'0',rx:'38',ry:'24',transform:'translate(2 0)'}],
      ['circle',{id:'irisL',r:'14'}],['circle',{id:'lightL',r:'2'}],['path',{id:'brow',d:'M1 2L14 4'}]],
    ['path',{id:'whiteR',d:'M144 60Q180 -10 216 60Q180 120 144 60Z'}],
    ['circle',{id:'irisR',cx:'180',cy:'58',r:'12'}]);
  const L={white:'whiteL',iris:'irisL',light:'lightL',blink:'blinkL',lash:{id:'edgeL',width:4,stroke:'#221032'}};
  const R={white:'whiteR',iris:'irisR',blink:'blinkR',lash:{id:'edgeR',stroke:'black',width:3.5}};
  return {session:documentSession(source),L,R};
}

test('眼窗生成的睫线位于原组前景下，左眼闭合保留线宽，右侧独立，重开可撤销',()=>{
  const {session,L,R}=eyes(),before=structuredClone(session.model.source);
  const request={head:{eyes:{L,R},gaze:[2,2]},cues:[{at:.5,face:{blinkL:1}}]};
  const {draft,command}=prepareEdit(session,request);
  assert.deepEqual(session.model.source,before);
  const m=draft.model,svg=m.source.svg;
  assert.deepEqual(svg[2].slice(2).map(n=>n[1].id),['whiteL','irisL','lightL','edgeL','brow']);
  assert.equal(svg.at(-1)[1].id,'edgeR');
  const get=id=>indexTree(svg).get(id)[1];
  assert.equal(get('edgeL').transform,get('whiteL').transform);
  assert.equal(get('edgeL')['stroke-width'],'4');
  for(const side of ['L','R']){
    const edge='edge'+side,axis='blink'+side;
    const d=get(edge).d,shape=bindOutline(d,m.rig.outlines.filter(f=>f.target===edge));
    assert.equal(shape({blinkL:1,blinkR:1,[axis]:0}),d);
    const point=k=>pointList(pathSegments(shape({[axis]:k})))[12];
    const [eye]=m.rig.eyes.filter(e=>e.parameter===axis);
    const [x,y,closed]=eye.closedAnchors[1];
    assert.ok(Math.abs(point(0).y-y)<1e-6);
    assert.ok(Math.abs(point(1).y-closed)<1e-6);
    assert.ok(point(.5).y>y&&point(.5).y<closed);
    assert.ok(Math.abs(point(.4).x-x)<1e-6);
  }
  session.dispatch(command);
  const reopen=documentSession(JSON.parse(JSON.stringify(session.model)));
  reopen.dispatch({op:'undo'});
  assert.deepEqual(reopen.model.source,before);
  assert.equal(reopen.model.rig.eyes.length,0);
  reopen.dispatch({op:'redo'});
  assert.deepEqual(reopen.model.rig,m.rig);
  assert.deepEqual(reopen.model.source,m.source);
});

test('圆形眼窗兼容共用轴和指定层次，整组转头保留关联',()=>{
  const {session,L,R}=eyes();
  const white=session.model.source.svg[2][2];white[0]='circle';white[1]={id:'whiteL',r:'24'};
  delete L.blink;delete R.blink;L.lash.before='brow';
  const turn={parts:{face:'eyeL',eye:'irisR'}};
  const {draft}=prepareEdit(session,{head:{turn,eyes:{L,R}}});
  assert.deepEqual(draft.model.rig.outlines.map(o=>o.axes[0].parameter),['blink','blink']);
  assert.equal(draft.model.source.svg[2].at(-2)[1].id,'edgeL');
});

test('原稿冲突和笔画错误定位到单眼，失败不改原文件',()=>{
  const {session,L,R}=eyes(),src=structuredClone(session.model);
  for(const lash of [{width:0},{id:'whiteL'},{before:'whiteR'},{stroke:'bad-color'},{stroke:'NONE'},{extra:3}]){
    const error={at:'head.eyes.L'};
    assert.throws(()=>prepareEdit(session,{head:{eyes:{L:{...L,lash:{...L.lash,...lash}}}}}),error);
  }
  assert.throws(()=>prepareEdit(session,{head:{eyes:{L:{...L,upper:'brow'}}}}),/已有上睫/);
  assert.throws(()=>prepareEdit(session,{head:{turn:{parts:{face:'eyeL',eye:'whiteR'}},eyes:{L,R}}}),/转头/);
  R.lash.id='edgeL';
  assert.throws(()=>prepareEdit(session,{head:{eyes:{L,R}}}),{at:'head.eyes.R'});
  assert.deepEqual(session.model,src);
});

test('帮助短例可直接试算。已有手绘眼睑只用独立眨眼轴',async()=>{
  const {hits,samples}=await runAI(['help','--find','生成眼线+单眼眨眼+剪眼窗']);
  assert.deepEqual(hits,{'生成眼线':['head lash'],'单眼眨眼':['head wink'],'剪眼窗':['stencil.set']});
  const source=readSource(fileURLToPath(new URL('examples/face-plan.svg',import.meta.url)));
  const {draft}=prepareEdit(documentSession(source),samples['head wink'].do);
  assert.deepEqual(draft.model.rig.eyes.map(e=>e.parameter),['blinkL','blinkR']);
  assert.deepEqual(draft.model.source,source.source);
  assert.equal(prepareEdit(eyes().session,samples['head lash'].do).draft.model.rig.outlines.length,1);
});
