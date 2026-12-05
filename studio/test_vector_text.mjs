import test from 'node:test';
import assert from 'node:assert/strict';
import {documentSession,svgXml} from './model.mjs';
import {blankProject} from './project-settings.mjs';

test('plain and styled text contents round-trip with XML metacharacters, child ownership, and protected mixed runs',()=>{
  const session=documentSession(blankProject('文字',200,120)),create=(tag,id,parent,text,attrs={})=>session.dispatch({op:'create',tag,id,parent,text,attrs});
  create('text','name',null,'A < B & C',{x:'12',y:'18'});
  assert.match(svgXml(session.model.source.svg),/A &lt; B &amp; C/);
  session.dispatch({op:'text',id:'name',value:'雨'});
  create('tspan','ending','name','丝',{dx:'1','font-weight':'bold'});
  create('tspan','accent','ending','字',{fill:'#298f87'});
  const before=svgXml(session.model.source.svg),rev=session.model.revision;
  assert.throws(()=>session.dispatch({op:'text',id:'name',value:'覆盖'}),/子元素/);
  assert.throws(()=>create('tspan','orphan',null,'失去归属'),/不能包含/);
  assert.throws(()=>create('circle','illegal','ending',undefined,{r:'4'}),/不能包含/);
  assert.equal(session.model.revision,rev);assert.equal(svgXml(session.model.source.svg),before);
  session.dispatch({op:'text',id:'accent',value:'<&>'});
  const again=documentSession(JSON.parse(JSON.stringify(session.model)));
  assert.equal(again.index.get('accent')[2],'<&>');assert.equal(again.index.get('ending')[2],'丝');
  again.dispatch({op:'undo'});assert.equal(svgXml(again.model.source.svg),before);
});
