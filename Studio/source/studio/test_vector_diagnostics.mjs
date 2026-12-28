import test from 'node:test';
import assert from 'node:assert/strict';
import {blankProject} from './project-settings.mjs';
import {svgSupport} from './svg-support.mjs';
import {sourceResourceUses} from './release-resources.mjs';

test('CSS audit distinguishes object geometry, conditional style, state, external dependencies and literal strings',()=>{
  const m=blankProject('诊断',150,90);
  m.source.svg.push(['style',{id:'sheet'},'/* @import "no.css"; */ @import url("real.css"); @media (min-width:10px){.edge {transform:translate(2px)} #else:hover { fill:red }} @font-face{font-family:"Title";src:url("font.woff2")} .edge{--literal:"url(fake.png)";fill:url(#absent)} tspan[id]{stroke:#515151}'],
    ['path',{id:'not-a-match',d:'M0 0h2v2z'}],['rect',{id:'hit',class:'edge',width:'10',height:'4'}],['text',{id:'heading'},'a',['tspan',{id:'native-tspan-1'},'b']],
    ['svg',{id:'view',viewBox:'0 0 10 10'},['circle',{id:'dot',r:'4',style:'cx:3px;transition:opacity .2s'}]]);
  m.source.processingInstructions=[{target:'xml-stylesheet',data:'href="design.css" type="text/css"'}];
  const issues=svgSupport(m).issues,kind=code=>issues.filter(i=>i.code===code);
  assert.deepEqual(kind('css-driven-geometry').map(i=>i.id),['hit','dot']);
  assert.equal(kind('external-stylesheet')[0].uri,'real.css');assert.equal(issues.filter(i=>i.uri==='real.css').length,1);
  assert.equal(kind('missing-reference')[0].uri,'#absent');assert.equal(kind('missing-reference')[0].id,'sheet');
  assert.deepEqual([...sourceResourceUses(m.source.svg).keys()],['real.css','font.woff2','#absent']);
  assert.ok(kind('external-resource')[0].path.includes('style'));assert.equal(kind('font-face').length,1);
  assert.deepEqual(['mixed-text','nested-viewport','stateful-selector','conditional-style','css-animation','stylesheet-pi','generated-id-selector'].map(c=>kind(c).length),Array(7).fill(1));
  assert.ok(!issues.some(i=>i.code==='native-only'&&i.tag==='tspan'));
});
test('malformed selectors keep their source and are diagnosed without aborting the rest of the report',()=>{
  const m=blankProject('检查',30,30);
  m.source.svg.push(['style',{id:'bad'},'.p{color:red'],['style',{id:'ok'},'#r{fill:blue}'],['rect',{id:'r',width:'4',height:'5'}]);
  assert.deepEqual(svgSupport(m).issues.map(v=>[v.code,v.id]),[['unparsed-stylesheet','bad']]);
  assert.equal(m.source.svg[2][2],'.p{color:red');
});
