import test from 'node:test';
import assert from 'node:assert/strict';
import {blankProject} from './project-settings.mjs';
import {documentSession,svgXml} from './model.mjs';
import {pathSegments} from './path-data.mjs';
import {booleanContours} from './path-boolean.mjs';
import {at} from './geometry.mjs';

const ring='M0 0h60v60H0z M15 15h30v30H15z',stripe='M20 -5h20v70H20z';
function fixture(rule='evenodd'){
  const m=blankProject('布尔',100,90);
  m.source.svg.push(['g',{id:'group','fill-rule':rule},['path',{id:'subject',d:ring,fill:'#07808f'}]],['path',{id:'stripe',d:stripe,fill:'black'}]);
  return documentSession(m);
}
function absArea(d){
  let total=0;
  for(const seg of pathSegments(d))if(seg.type!=='M')total+=seg.from[0]*seg.end[1]-seg.from[1]*seg.end[0];
  return Math.abs(total)/2;
}
const bool=(operation,ids=['subject','stripe'])=>({op:'path.boolean',ids,operation,tolerance:.01});

test('odd-even and nonzero winding, multi-ring outputs, all operations, pristine source and reopen/undo',()=>{
  for(const [rule,areas] of [['evenodd',[3500,600,2100]],['nonzero',[3800,1200,2400]]]){
    for(const [i,op] of ['union','intersection','difference'].entries()){
      const s=fixture(rule),original=svgXml(s.model.source.svg),cmd=bool(op);
      const draft=s.preview(cmd);assert.equal(svgXml(s.model.source.svg),original);
      s.dispatch(cmd);const master=s.index.get('subject'),record=s.model.provenance.pathBooleans[0];
      assert.equal(absArea(master[1].d),areas[i]);assert.equal(master[1].fill,'#07808f');assert.ok(!s.index.has('stripe'));
      assert.deepEqual(s.model,draft.model);assert.deepEqual(record.operands.map(o=>o.fillRule),[rule,'nonzero']);
      assert.deepEqual(record.operands.map(o=>o.node[1].d),[ring,stripe]);
      const reopened=documentSession(JSON.parse(JSON.stringify(s.model)));reopened.dispatch({op:'undo'});
      assert.equal(svgXml(reopened.model.source.svg),original);reopened.dispatch({op:'redo'});
      assert.equal(reopened.index.get('subject')[1].d,master[1].d);
    }
  }
});
test('three operands, sibling deletions from different parents, reflected subject and empty result remain editable',()=>{
  const s=fixture('nonzero');
  s.dispatch({op:'batch',commands:[{op:'transform',id:'group',value:'translate(65 0) scale(-1 1)'},{op:'create',id:'third',tag:'path',parent:'group',attrs:{d:'M50 2h5v6h-5Z'}}]});
  const old=svgXml(s.model.source.svg);
  s.dispatch(bool('difference',['subject','stripe','third']));assert.equal(absArea(s.index.get('subject')[1].d),2370);
  assert.equal(s.index.get('group')[1].transform,'translate(65 0) scale(-1 1)');
  s.dispatch({op:'undo'});assert.equal(svgXml(s.model.source.svg),old);
  s.dispatch({op:'transform',id:'stripe',value:'translate(160 0)'});s.dispatch(bool('intersection'));
  assert.equal(s.index.get('subject')[1].d,'');assert.equal(s.model.provenance.pathBooleans[0].outputRings,0);
  s.dispatch({op:'attr',id:'subject',name:'d',value:'M0 0h4v4z'});assert.ok(s.index.get('subject')[1].d);
});
test('a disjoint intermediate result stays empty through later intersections and differences',()=>{
  const rect=(id,x,w)=>({id,matrix:[1,0,0,1,x,0],d:'M0 0 h'+w+' v6 h-'+w+' z',fillRule:'nonzero'});
  const a=rect('a',0,10),far=rect('far',20,10),whole=rect('whole',-5,20);
  assert.equal(booleanContours([a,far,whole],'intersection',.01).outputRings,0);
  assert.equal(booleanContours([a,whole,far],'difference',.01).outputRings,0);
  assert.equal(booleanContours([a,rect('touch',10,5)],'intersection',.01).outputRings,0);
});
test('an independently evaluated cubic under shear and nonuniform scale stays within the requested input tolerance',()=>{
  const matrix=[1.2,.3,.4,1.5,7,-3],subject={id:'curve',matrix,d:'M0 0 C0 50 80 85 100 0 Z',fillRule:'nonzero'};
  const whole={id:'extent',matrix:[1,0,0,1,0,0],d:'M-300 -300 H400 V400 H-300 Z',fillRule:'nonzero'};
  const closest=(p,a,b)=>{
    const dx=b[0]-a[0],dy=b[1]-a[1],t=Math.max(0,Math.min(1,((p[0]-a[0])*dx+(p[1]-a[1])*dy)/(dx*dx+dy*dy)));
    return Math.hypot(p[0]-a[0]-t*dx,p[1]-a[1]-t*dy);
  };
  const errors=[];
  for(const tolerance of [.4,.08,.015]){
    const out=booleanContours([subject,whole],'intersection',tolerance),edges=pathSegments(out.d).filter(s=>s.type!=='M').map(s=>[at(matrix,s.from),at(matrix,s.end)]);
    let worst=0;
    for(let i=0;i<=2000;i++){
      const t=i/2000,u=1-t,p=at(matrix,[3*u*t*t*80+t**3*100,3*u*u*t*50+3*u*t*t*85]);
      worst=Math.max(worst,Math.min(...edges.map(([a,b])=>closest(p,a,b))));
    }
    assert.ok(worst<tolerance);errors.push({tolerance,worst,vertices:out.outputVertices});
  }
  assert.ok(errors[2].worst<errors[0].worst);console.log('独立三次曲线到布尔结果边界',JSON.stringify(errors));
});
test('open or collapsed inputs, references and active bindings fail atomically; author CSS fill rule can be supplied explicitly',()=>{
  const s=fixture();s.dispatch({op:'create',tag:'style',id:'rule',text:'#subject {fill-rule:evenodd}'});
  const cmd=bool('union');assert.throws(()=>s.dispatch(cmd),/fillRules/);
  const confirmed={...cmd,fillRules:{subject:'evenodd',stripe:'nonzero'}};
  s.dispatch(confirmed);s.dispatch({op:'undo'});
  s.dispatch({op:'attr',id:'stripe',name:'d',value:'M0 0L0 1L2 2'});
  const old=svgXml(s.model.source.svg),rev=s.model.revision;
  assert.throws(()=>s.dispatch(confirmed),/开放子路径/);assert.equal(svgXml(s.model.source.svg),old);assert.equal(s.model.revision,rev);
  s.dispatch({op:'attr',id:'stripe',name:'d',value:'M0 0 L2 0L4 0 Z'});assert.throws(()=>s.dispatch(confirmed),/退化/);
  s.dispatch({op:'attr',id:'stripe',name:'d',value:stripe});
  s.dispatch({op:'create',tag:'use',id:'shared',attrs:{href:'#stripe'}});assert.throws(()=>s.dispatch(confirmed),/被 SVG 引用/);
  s.dispatch({op:'delete',id:'shared'});
  s.dispatch({op:'param.set',id:'angle',value:{min:-15,max:15}});
  s.dispatch({op:'binding.set',kind:'bone',value:{id:'head',members:['stripe'],pivot:[0,0],roll:'angle'}});
  assert.throws(()=>s.dispatch(confirmed),/关联绑定/);
});
