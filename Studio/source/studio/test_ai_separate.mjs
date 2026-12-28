import test from 'node:test';
import assert from 'node:assert/strict';
import {blankProject} from './project-settings.mjs';
import {documentSession} from './model.mjs';
import {prepareEdit} from './ai-task.mjs';
import {findItems} from './ai-query.mjs';
import {pathSegments} from './path-data.mjs';
import {modelingFixture} from './test_modeling_fixture.mjs';

function sample(d='m1 2 4 0 0 3z m9 6 2 0 0 4z'){
  const m=blankProject('分件练习',150,100);
  m.source.svg.push(['g',{id:'parent',transform:'translate(120 4)'},
    ['path',{id:'ink',d,style:'fill:#843112;opacity:.85',transform:'scale(-2 3)'}]]);
  return documentSession(m);
}
const cut={id:'ink',newId:'feather',contour:0};
const doSplit=(s,...rows)=>prepareEdit(s,{revision:s.model.revision,separate:rows});
const path=(session,id)=>pathSegments(session.index.get(id)[1].d);

test('同级拆片保留相对 M 的隐式连线、内联样式和变换。新件能在同批编组和试算，重开可撤销',()=>{
  const s=sample(),original=structuredClone(s.model.source);
  const {command,result}=prepareEdit(s,{revision:0,separate:[cut],groups:{plume:['ink','feather']},
    paint:[{id:'feather',attrs:{stroke:'#fc1'}}]});
  assert.equal(result.separate.count,1);
  assert.deepEqual(s.model.source,original);
  s.dispatch(command);
  const next=documentSession(JSON.parse(JSON.stringify(s.model)));
  assert.deepEqual(next.index.get('plume').slice(2).map(n=>n[1].id),['ink','feather']);
  for(const name of ['style','transform'])assert.equal(next.index.get('ink')[1][name],next.index.get('feather')[1][name]);
  assert.deepEqual(path(next,'feather').map(s=>s.end),[[1,2],[5,2],[5,5],[1,2]]);
  assert.deepEqual(path(next,'ink').map(s=>s.end),[[10,8],[12,8],[12,12],[10,8]]);
  next.dispatch({op:'undo'});
  assert.deepEqual(next.model.source,original);
  next.dispatch({op:'redo'});
  assert.deepEqual(next.model.source,s.model.source);
});

test('画布补弧，两侧保住原来两个 S 的反射柄，在局部坐标能重放相同几何',()=>{
  const s=sample('M0 0 C1 2 2 2 3 0 S5 -2 6 0 S8 2 9 0 V6 H0 Z');
  const segments=[2,2],pick=findItems(s.model,{contours:'ink',segments});
  assert.deepEqual(pick.local,[[3,0],[6,0]]);
  assert.deepEqual(pick.svg,[[114,4],[108,4]]);
  const item={id:'ink',newId:'piece',segments,join:[4,3,5,3]};
  const a=doSplit(s,item),b=doSplit(s,{...item,space:'svg',join:[112,13,110,13]});
  assert.deepEqual(a.draft.model.source,b.draft.model.source);
  s.dispatch(a.command);
  const piece=path(s,'piece'),ink=path(s,'ink');
  assert.deepEqual(piece[1].c1,[4,-2]);
  assert.deepEqual(ink[3].c1,[7,2]);
  assert.deepEqual(piece[2].c1,ink[2].c2);
  assert.deepEqual(piece[2].c2,ink[2].c1);
  assert.deepEqual(piece[2].end,pick.local[0]);
});

test('独立回弧不改原件。保留 A、Q 和 T 的控制点以及其他闭合轮廓',()=>{
  const s=sample('M1 1 q1 2 2 0 t2 0 a1 2 30 0 1 2 0 t3 0 V5H1Z m6 6 h4v3Z');
  const item={id:'ink',newId:'tail',segments:[2,3],join:'line',back:[7,3,4,4]};
  const before=path(s,'ink');
  s.dispatch(doSplit(s,item).command);
  const a=path(s,'ink'),b=path(s,'tail');
  assert.equal(a[2].type,'L');
  assert.deepEqual(a[3].q,before[4].q);
  assert.deepEqual(b[1].q,before[2].q);
  assert.deepEqual(b[2].arc,before[3].arc);
  assert.deepEqual(b[3].c1,[7,3]);
  assert.deepEqual(b[3].c2,[4,4]);
  assert.deepEqual(a.slice(-4).map(s=>s.end),before.slice(-4).map(s=>s.end));
});

test('局部骨权重随新件，逐顶点网格保留同主网格链接，不重复创建整张网格',()=>{
  for(const weights of [true,false]){
    const m=modelingFixture();
    const skin=m.rig.skins[0];
    const [group]=m.source.svg.filter(n=>n[1]?.id==='character');
    group.push(['path',{id:'ink',d:'M1 1H12V4Z M60 2H74V5Z'}]);
    if(weights)m.rig.skins.push({id:'featherBase',target:'ink',weights:{lower:1}});
    else m.rig.skins.push({...structuredClone(skin),id:'featherBase',target:'ink'});
    const s=documentSession(m),{draft,result}=doSplit(s,cut);
    const summary=result.separate.first[0],rig=draft.model.rig;
    if(weights)assert.deepEqual(rig.skins.find(r=>r.id===summary.inheritedSkin).weights,{lower:1});
    else{
      assert.equal(summary.sharedMesh,'featherBase');
      assert.equal(rig.meshLinks.find(r=>r.target==='feather').source,'featherBase');
      assert.equal(rig.skins.length,m.rig.skins.length);
    }
  }
});

test('不覆盖已绑关键形，不错用旧段号，非法切段或任一重复 ID 会拦下全批',()=>{
  const s=sample(),before=structuredClone(s.model);
  const piece={id:'ink',newId:'bit',segments:[1,1],join:'line'};
  assert.throws(()=>prepareEdit(s,{separate:[cut]}),/revision/);
  assert.throws(()=>prepareEdit(s,{revision:8,separate:[cut]}),/冲突/);
  for(const bad of [{...cut,contour:-1},{...cut,newId:'parent'},{...cut,back:'line'},{...piece,foo:2},
    {...piece,join:null},{...piece,back:null},{...piece,space:'screen'},{...piece,join:[0,1]},
    ...[[0,1],[1,2],[1,3],[2,5],[5,3]].map(segments=>({...piece,segments}))])
    assert.throws(()=>doSplit(s,bad),e=>e.at==='separate[0]');
  assert.throws(()=>doSplit(s,cut,{...cut,newId:'again'}),e=>e.at==='separate[1]'&&/重查/.test(e.message));
  assert.deepEqual(s.model,before);
  const draw=sample('M2 3H5V7');
  assert.throws(()=>doSplit(draw,piece),/闭合/);
  s.dispatch({op:'param.set',id:'turn',value:{min:0,max:1}});
  s.dispatch({op:'form.set',value:{id:'mark',target:'ink',axes:[{parameter:'turn',keys:[0,1]}],
    keys:[{at:[1],value:{move:[5,0]}}]}});
  assert.throws(()=>doSplit(s,cut),/关键形/);
});

function referenced(...extra){
  const m=blankProject('画稿引用',200,140);
  m.source.svg.push(['g',{id:'block'},['path',{id:'ink',class:'line',d:'M10 10h20v20h-20Z M50 10h20v20h-20Z'}]],...extra);
  return documentSession(m);
}

test('拆片不能让引用原件的实例缺笔，也不能激活原本无效的实例',()=>{
  for(const [tag,attrs] of [['use',{href:'#ink'}],['use',{'xlink:href':'#ink'}],
    ['textPath',{href:'#ink'}],['use',{href:'#feather'}]]){
    const s=referenced([tag,{id:'copy',...attrs}]),before=structuredClone(s.model);
    for(const row of [cut,{id:'ink',newId:'feather',segments:[1,2],join:'line'}])
      assert.throws(()=>doSplit(s,row),e=>e.at==='separate[0]'&&/引用.*copy/.test(e.message));
    assert.deepEqual(s.model,before);
  }
});

test('覆盖路径 d 或导致新件变色的 CSS 会阻止拆片，失败时保留原稿',()=>{
  const d='d:path("M10 10h60v20h-60Z")';
  for(const css of [null,'#ink{'+d+'}', '.line { /* path */ '+d+' !important }',
    '@media screen { path.other, path.line { '+d+' } }','#feather{'+d+'}',
    '[id="ink"]{fill:blue}',"[id='feather']{fill:green}",'#feather{opacity:0}']){
    const s=css?referenced(['style',{},css]):referenced();
    if(!css)s.index.get('ink')[1].style='fill:red; /* path */ '+d;
    const before=structuredClone(s.model);
    assert.throws(()=>doSplit(s,cut),e=>e.at==='separate[0]'&&/CSS/.test(e.message));
    assert.deepEqual(s.model,before);
  }
});

test('父组实例和无关的 CSS 几何不影响正常拆片，原件专属画色仍复制到新件',()=>{
  const css='#other{d:path("M0 0L1 2")} #ink,#feather{stroke:none} #ink{fill:#362508}';
  const s=referenced(['use',{id:'copy',href:'#block'}],['style',{},css]);
  const before=structuredClone(s.model.source);
  s.dispatch(doSplit(s,cut).command);
  assert.equal(s.index.get('copy')[1].href,'#block');
  assert.deepEqual(s.index.get('block').slice(2).map(n=>n[1].id),['ink','feather']);
  assert.match(s.model.source.svg.at(-1)[2],/#feather\{fill:#362508\}/);
  s.dispatch({op:'undo'});
  assert.deepEqual(s.model.source,before);
});
