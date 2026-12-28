import test from 'node:test';
import assert from 'node:assert/strict';
import {documentSession} from './model.mjs';
import {blankProject} from './project-settings.mjs';
import {prepareEdit} from './ai-task.mjs';

function sample(fill='grey',parent={},attrs={},extra=[]){
  const m=blankProject('透明灰边',80,60);
  m.source.svg.push(['rect',{id:'paper',width:'80',height:'60',fill:'#fefefe'}],
    ['rect',{id:'ring',width:'4',height:'4',fill:'#b0b1b2'}],
    ['g',{id:'shadow',...parent},
      ['path',{id:'ink',d:'M2 6H24V28Z',fill,stroke:'#123',...attrs}],
      ['circle',{id:'button',cx:'12',cy:'12',r:'4',fill:'#fff'}]],...extra);
  return documentSession(m);
}

const lift=(s,id='ink',unmatte='#fefefe')=>prepareEdit(s,{paint:[{id,unmatte}]});
const fill=(s,id='ink')=>s.index.get(id)[1].fill;
const hex=bytes=>'#'+Buffer.from(bytes).toString('hex');

test('按已知纸色只改目标填色，前序改色生效，重开可一次撤销和重做',()=>{
  const s=sample('#ffe'),before=structuredClone(s.model);
  const {draft,command}=prepareEdit(s,{paint:[
    {id:'paper',attrs:{display:'none'}},
    {id:'ink',attrs:{fill:'grey'}},
    {ids:['ink','button'],unmatte:'#fefefe'}
  ]});
  assert.deepEqual(s.model,before);
  const opened=documentSession(JSON.parse(JSON.stringify(draft.model)));
  assert.equal(fill(opened),'#0000007e');
  assert.equal(fill(opened,'button'),'#fff');
  assert.equal(command.commands.some(c=>c.id==='button'),false);
  assert.equal(opened.index.get('ink')[1].stroke,'#123');
  assert.equal(opened.index.get('paper')[1].display,'none');
  for(const key of ['rig','pose','animation'])assert.deepEqual(opened.model[key],before[key]);
  assert.throws(()=>lift(opened),/不透明/);
  opened.dispatch({op:'undo'});
  assert.deepEqual(opened.model.source,before.source);
  opened.dispatch({op:'redo'});
  assert.deepEqual(opened.model.source,draft.model.source);
  assert.throws(()=>opened.dispatch(command),/版本冲突/);
});

test('浅、深和彩色纸上的单层复合逐通道误差不超过 1，最小 alpha 至少一个通道抵达色域边缘',()=>{
  for(const paper of [[0,0,0],[255,255,255],[254,254,254],[20,136,250],[0,200,255]]){
    const m=blankProject('色阶',256,10);
    const ids=[],colors=[];
    for(let r=0;r<256;r++){
      const color=[r,(r*7)%256,255-r];
      if(hex(color)===hex(paper))continue;
      const id='block'+r;
      ids.push(id);colors.push(color);
      m.source.svg.push(['rect',{id,x:String(r),width:'1',height:'10',fill:hex(color)}]);
    }
    const {draft}=prepareEdit(documentSession(m),{paint:[{ids,unmatte:hex(paper)}]});
    const opened=documentSession(draft.model);
    ids.forEach((id,index)=>{
      const [r,g,b,a=255]=Buffer.from(fill(opened,id).slice(1),'hex'),fg=[r,g,b];
      assert.ok(a>0&&fg.some(c=>c===0||c===255));
      fg.forEach((c,i)=>{
        const over=Math.round((c*a+paper[i]*(255-a))/255);
        assert.ok(Math.abs(over-colors[index][i])<=1);
      });
    });
  }
});

test('支持确定的灰色名、十六进制缩写和整数 RGB，保留极色原值',()=>{
  for(const [ink,paper,value] of [
    ['darkgrey','white','#00000056'],['silver','#fff','#0000003f'],['#888','#000','#ffffff88'],
    ['rgb(63, 40, 0)','black','#ffa2003f']
  ]){
    assert.equal(lift(sample(ink),'ink',paper).command.commands[0].value,value);
  }
  assert.throws(()=>lift(sample('black')),/完全不透明/);
});

test('整批保护已有透明、引用、遮罩、样式、隐藏和同纸色留白，返回错误对象位置',()=>{
  for(const s of [sample('none'),sample('url(#ink)'),sample('#8887'),sample('#fefefe'),
    sample('grey',{opacity:'0.8'}),sample('grey',{}, {'fill-opacity':'.5'}),
    sample('grey',{}, {style:'fill:#222 !important'}),sample('grey',{display:'none'}),
    sample('grey',{mask:'url(#silk)'}),sample('grey',{filter:'url(#blur)'}),
    sample('grey',{style:'mix-blend-mode:multiply'}),sample('grey',{visibility:'hidden'}),
    sample('grey',{}, {},[['use',{href:'#shadow'}]]),sample('grey',{}, {},[['use',{'xlink:href':'#ink'}]]),
    sample('grey',{}, {},[['use',{href:'#%69nk'}]])]){
    const before=structuredClone(s.model);
    assert.throws(()=>prepareEdit(s,{paint:[{ids:['ring','ink'],unmatte:'#fefefe'}]}),e=>e.at==='paint[0].ink.fill');
    assert.deepEqual(s.model,before);
  }
  assert.throws(()=>lift(sample('grey',{}, {},[['style',{},'.ink{fill:red}']])),/CSS/);
  assert.throws(()=>lift(sample(),'shadow'),/图元/);
  assert.throws(()=>lift(sample(),'ink','#fff0'),/纸色/);
  for(const row of [{ids:['ink','ink']},{id:'ink',style:{fill:'black'}},{id:'ink',attrs:{fill:'black'}}])
    assert.throws(()=>prepareEdit(sample(),{paint:[{...row,unmatte:'#fff'}]}),/重复|分行/);
});
