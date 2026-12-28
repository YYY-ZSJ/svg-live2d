import test from 'node:test';
import assert from 'node:assert/strict';
import {blankProject} from './project-settings.mjs';
import {documentSession,svgXml} from './model.mjs';
import {at} from './geometry.mjs';
import {layoutGeometry} from './vector-layout-geometry.mjs';
import {sourcePivot} from './vector-pivot.mjs';

function fixture(){
  const m=blankProject('枢轴',200,130);
  m.source.svg.push(['g',{id:'parent',transform:'translate(61 30) rotate(25) scale(-1.4 .72)'},
    ['g',{id:'child',transform:'skewX(17) translate(4 -6)'},['path',{id:'leaf',d:'M3 4 Q18 -1 28 5 L6 21Z',transform:'rotate(-23 4 6)'}]]],
    ['g',{id:'dest',transform:'translate(35 11) rotate(13) scale(.84 1.61)'}]);
  return documentSession(m);
}
const samples=[[0,0],[5,3],[23,-6],[-5,8]],err=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
function posed(p,o,angle,sx,sy,dx,dy){
  const a=angle*Math.PI/180,x=(p[0]-o[0])*sx,y=(p[1]-o[1])*sy;
  return [o[0]+x*Math.cos(a)-y*Math.sin(a)+dx,o[1]+x*Math.sin(a)+y*Math.cos(a)+dy];
}
function matrix(s){return layoutGeometry(s.model,s.index,{ids:['leaf'],measure:false}).entries.get('leaf').matrix;}

test('local and root edits respect the stored pivot across reflected, skewed and anisotropic parents',()=>{
  for(const space of ['local','root']){
    const s=fixture(),old=matrix(s),before=svgXml(s.model.source.svg),p=[8,-3],root=at(old,p);
    s.dispatch({op:'transform.pivot',id:'leaf',x:root[0],y:root[1],space:'root'});
    const pivot=sourcePivot(s.model,s.index,'leaf');
    assert.ok(err(pivot.local,p)<1e-10);assert.deepEqual(matrix(s),old);
    const args=[29,-.82,1.58,6,-4];
    s.dispatch({op:'transform.around',id:'leaf',space,angle:args[0],scaleX:args[1],scaleY:args[2],dx:args[3],dy:args[4]});
    const actual=matrix(s);
    for(const v of samples){
      const expected=space==='root'?posed(at(old,v),root,...args):at(old,posed(v,p,...args));
      assert.ok(err(at(actual,v),expected)<1e-10);
    }
    s.dispatch({op:'reparent',id:'leaf',parent:'dest'});
    for(const v of samples)assert.ok(err(at(matrix(s),v),at(actual,v))<1e-10);
    assert.ok(err(sourcePivot(s.model,s.index,'leaf').root,at(actual,p))<1e-10);
    const end=svgXml(s.model.source.svg),again=documentSession(JSON.parse(JSON.stringify(s.model)));
    for(let i=0;i<3;i++)again.dispatch({op:'undo'});assert.equal(svgXml(again.model.source.svg),before);
    for(let i=0;i<3;i++)again.dispatch({op:'redo'});assert.equal(svgXml(again.model.source.svg),end);
  }
});
test('reset restores original local origin; invalid data, singular root basis and CSS transforms are rejected',()=>{
  const s=fixture();
  s.dispatch({op:'transform.pivot',id:'leaf',x:1,y:2});s.dispatch({op:'transform.pivot',id:'leaf',clear:true});
  assert.deepEqual(sourcePivot(s.model,s.index,'leaf').local,[0,0]);
  assert.throws(()=>s.dispatch({op:'transform.around',id:'leaf',scaleX:0}),/缩放/);
  s.dispatch({op:'transform',id:'parent',value:'scale(0 1)'});
  assert.throws(()=>s.dispatch({op:'transform.pivot',id:'leaf',x:2,y:3,space:'root'}),/退化/);
  s.dispatch({op:'attr',id:'parent',name:'style',value:'transform:translateX(2px)'});
  assert.throws(()=>s.dispatch({op:'transform.around',id:'leaf',angle:6}),/CSS/);
});
