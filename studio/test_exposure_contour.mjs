import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {cutBezier,segmentPoint} from './path-topology.mjs';
import {at,invert,unit} from './geometry.mjs';
import {pathSegments} from './path-data.mjs';
import {continuePolynomial,contourCandidates,witnessedAdditions} from './exposure-contour.mjs';
import {documentSession} from './model.mjs';
import {blankProject} from './project-settings.mjs';
import {exposureFingerprint} from './exposure-input.mjs';
import {classifyExposure} from './exposure-grid.mjs';
import {sharedOutline} from './exposure-outline.mjs';
import {combinedCubic} from './exposure-cubic-span.mjs';

const cubic=p=>({type:'C',command:'C',from:p[0],c1:p[1],c2:p[2],end:p[3]});
const format=p=>p.join(' ');
const curveText=p=>'C'+p.slice(1).map(format).join(' ');

function damagedCurve(){
  const parent=[[0,0],[3,4],[9,4],[12,0]],a=.34,b=.66;
  const first=cutBezier(parent,a)[0],last=cutBezier(parent,b)[1];
  const start=first.at(-1),finish=last[0];
  const d='M'+format(first[0])+curveText(first)+'L'+format([start[0],start[1]+2])+
    'L'+format([finish[0],finish[1]+2])+'L'+format(finish)+curveText(last)+'L12 9L0 9Z';
  return {parent,first,last,a,b,d,roi:[[3,1],[9,1],[9,7],[3,7]]};
}

test('clipped cubic, quadratic and line are recovered from surviving fragments in rotated and reflected coordinates',()=>{
  const curves=[[[0,0],[0,4],[8,7],[11,3]],[[0,0],[4,6],[10,0]],[[0,1],[12,1]]];
  const seg=p=>p.length===4?cubic(p):p.length===3?{type:'Q',from:p[0],q:p[1],end:p[2]}:{type:'L',from:p[0],end:p[1]};
  for(const source of curves)for(const matrix of [unit,[0,-3,1.7,0,-6,11],[-2,0,.4,3,40,-3]]){
    const p=source.map(v=>at(matrix,v)),whole=seg(p),left=seg(cutBezier(p,.35)[0]),right=seg(cutBezier(p,.65)[1]);
    const repair=continuePolynomial(left,right,1e-6);assert.ok(repair);
    for(let i=0;i<=20;i++)assert.ok(Math.hypot(...segmentPoint(repair.d,i/20).map((x,k)=>x-segmentPoint(whole,.35+.30*i/20)[k]))<1e-7);
  }
  assert.equal(continuePolynomial(cubic([[0,0],[1,0],[3,0],[4,0]]),cubic([[6,0],[6,3],[8,5],[12,0]]),.01),null);
});

test('adaptive pieces use the registered material pitch, keep prior curves and decline unsupported candidates',()=>{
  const {d,roi,parent,a,b,first,last}=damagedCurve();
  for(const matrix of [unit,[0,-3,2,0,15,40]]){
    const local=roi.map(p=>at(invert(matrix),p)),pitch=.025;
    const [result]=contourCandidates(d,local,matrix,pitch);
    assert.ok(result.newSpans>1&&result.maxChordDeviationInBack<=pitch);
    const segments=pathSegments(result.d).filter(s=>s.type==='C'),n=result.newSpans;
    assert.deepEqual(segments[n].from,last[0]);assert.deepEqual(segments.at(-1).end,first.at(-1));
    // The exact symmetric gap is bisected evenly. Every sample lies on the withheld parent.
    for(let i=0;i<n;i++)for(const t of [0,.42,1]){
      const p=segmentPoint(segments[i],t),q=segmentPoint(cubic(parent),a+(b-a)*(i+t)/n);
      assert.ok(Math.hypot(...p.map((v,k)=>v-q[k]))<1e-7);
    }
  }
  assert.deepEqual(contourCandidates(d,[[3,1],[9,1],[6,3],[9,7],[3,7]],unit,.05),[]);
  assert.deepEqual(contourCandidates('M0 0L4 0L7 4',roi,unit,.2),[]);
  assert.equal(contourCandidates(d,roi,unit,.05,'unsplit')[0].newSpans,1);
});

test('a confirmed original cubic must explain every retained control in the material sampling space',()=>{
  const {d,roi,parent}=damagedCurve();
  const [left,tail]=cutBezier(parent,.3),[gap,right]=cutBezier(tail,.3/.7);
  for(const local of [unit,[0,-2,.5,0,8,-7]]){
    const s=[left,gap,right].map(p=>cubic(p.map(q=>at(local,q))));
    const joined=combinedCubic(...s,invert(local),.05);
    assert.ok(joined.maxControlDeviationInBack<1e-10);
    const bad=structuredClone(s);bad[2].c2[1]+=.12;
    assert.equal(combinedCubic(...bad,invert(local),.05),null);
    const cusp=structuredClone(s);cusp[0].c2=cusp[0].end;
    assert.equal(combinedCubic(...cusp,invert(local),.05),null);
  }
  const [candidate]=contourCandidates(d,roi,unit,.05,'source-span');
  assert.equal(candidate.representation,'source-span');
  const reconstructed=pathSegments(candidate.d)[1];
  for(const t of [0,.21,.65,.96,1])
    assert.ok(Math.hypot(...segmentPoint(reconstructed,t).map((v,i)=>v-segmentPoint(cubic(parent),t)[i]))<1e-7);
});

test('a locally confirmed corner uses forward intersections of stable straight sides',()=>{
  const source='M-8 -4L-2 -1L-2 2L2 2L2 -2L8 -8L8 8L-8 8Z',roi=[[-3,-2.5],[3,-2.5],[3,3],[-3,3]];
  assert.deepEqual(contourCandidates(source,roi,unit,.05),[]);
  for(const map of [unit,[-2,0,.3,1.6,10,-8]]){
    const [c]=contourCandidates(source,roi.map(p=>at(invert(map),p)),map,.05,'corner');
    assert.equal(c.method,'confirmed-line-corner');assert.ok(Math.hypot(...c.vertex)<1e-10);assert.equal(c.newSpans,2);
  }
  const shallow='M-8 0L-2 0L-2 2L2 2L2 .03L8 .12L8 8L-8 8Z';
  assert.deepEqual(contourCandidates(shallow,roi,unit,.05,'corner'),[]);
  const runsAway='M-8 -1L-2 -.25L-2 2L2 2L2 -2L8 -1L8 8L-8 8Z';
  assert.deepEqual(contourCandidates(runsAway,roi,unit,.05,'corner'),[]);
  assert.deepEqual(contourCandidates(source.replace('L-2 -1','Q-5 -8 -2 -1'),roi,unit,.05,'corner'),[]);
});

test('removing one enclosed ring preserves intact SVG commands and the actual location of a following relative moveto',()=>{
  const outer='M-20,-20h50v50h-50z ',hole='m25,25v3h3v-3z ',adjacent='m12 0 5 0 0 3 -5 0z ',tail='M42,50h3v2z';
  const input=outer+hole+adjacent+tail,[c]=contourCandidates(input,[[4,4],[9,4],[9,9],[4,9]],unit,.1);
  assert.equal(c.method,'enclosed-void');assert.ok(c.d.startsWith(outer));assert.ok(c.d.endsWith(tail));
  const starts=d=>pathSegments(d).filter(s=>s.type==='M').map(s=>s.end);
  assert.deepEqual(starts(c.d),[[-20,-20],[17,5],[42,50]]);
  assert.equal(contourCandidates(outer+hole,[[4,4],[9,4],[9,9],[4,9]],unit,.1)[0].d,outer);
});

test('new paint must stay under the original occluder, inside the reviewed footprint, without removing existing material',()=>{
  const grid={w:4,h:1,x:0,y:0,step:1,inside:Uint8Array.from([1,1,1,1])};
  const old=x=>x<1,more=x=>x<3,front=Uint8Array.of(0,255,255,0),missing=Uint8Array.of(0,1,1,0);
  assert.deepEqual(witnessedAdditions(grid,front,missing,old,more,unit),{added:2,witnessed:2});
  assert.equal(witnessedAdditions(grid,front,missing,more,old,unit),null);
  assert.equal(witnessedAdditions(grid,[0,190,255,0],missing,old,more,unit),null);
  assert.equal(witnessedAdditions(grid,front,[0,0,1,0],old,more,unit),null);
  grid.inside[1]=0;assert.equal(witnessedAdditions(grid,front,missing,old,more,unit),null);
});

test('only permanent, fully opaque other foreground is discounted, and physically witnessed cells must still be a majority',()=>{
  const grid={w:4,h:1,x:0,y:0,step:1,inside:Uint8Array.of(1,1,1,1)},rest=[255,255,255,255],vis=new Uint8Array(4),map=new Uint8Array(4);
  classifyExposure(grid,rest,[0,0,0,220],[0,0,0,0],[255,255,0,255],null,map,vis);
  classifyExposure(grid,rest,[0,0,0,220],[0,0,0,0],[255,0,0,255],null,map,vis);
  assert.deepEqual([...vis],[1,3,2,0]);assert.deepEqual([...map],[0,1,1,0]);
  assert.deepEqual(witnessedAdditions(grid,rest,map,()=>false,x=>x<3,unit,vis),{added:3,witnessed:2,alwaysOtherForeground:1});
  assert.equal(witnessedAdditions(grid,rest,map,()=>false,()=>true,unit,vis),null);
  assert.equal(witnessedAdditions(grid,rest,[0,0,0,1],()=>false,()=>true,unit,[1,1,1,2]),null);
});

test('the fill can qualify while its authored stroke reaches beyond the confirmed cover or sampling window',()=>{
  const grid={w:5,h:5,x:0,y:0,step:1,inside:new Uint8Array(25).fill(1)};
  const cover=new Uint8Array(25).fill(255),missing=new Uint8Array(25).fill(1);
  const fill=(x,y)=>x===2.5&&y===2.5;
  const inspect=changed=>witnessedAdditions(grid,cover,missing,()=>false,fill,unit,null,changed);
  const stroke=(x,y)=>x===1.5&&y===2.5;
  assert.deepEqual(inspect(stroke),{added:1,witnessed:1,changedStrokeCells:1});
  assert.equal(inspect((x,y)=>x===.5&&y===2.5),null);
  cover[11]=180;assert.equal(inspect(stroke),null);
});

test('a rejected outline identifies the cell in both material and back coordinates without changing the guard',()=>{
  const grid={w:5,h:5,x:4,y:3,step:2,inside:new Uint8Array(25).fill(1)},map=[0,2,-3,0,12,9];
  const cover=new Uint8Array(25).fill(255),support=new Uint8Array(25).fill(1);
  // Cell (1,2) is (7,8) in the back group and (-12,23) on the authored path.
  const changed=(x,y)=>x===-12&&y===23;
  function reason(stroke=changed){
    let result;
    assert.equal(witnessedAdditions(grid,cover,support,()=>false,()=>false,map,null,stroke,r=>{result=r;}),null);
    return result;
  }
  cover[11]=180;
  assert.deepEqual(reason(),{code:'insufficient-cover',field:'stroke',sample:{cell:[1,2],back:[7,8],material:[-12,23],
    inside:true,restFrontAlpha:180,inSupportMask:true}});
  grid.inside[11]=0;assert.equal(reason().code,'outside-region');
  grid.inside[11]=1;cover[11]=255;assert.equal(reason((x,y)=>x===-12&&y===19).code,'grid-edge');
});

test('a motion coverage deficit distinguishes temporarily unverified paint from permanently hidden material',()=>{
  const grid={w:5,h:1,x:0,y:0,step:1,inside:[1,1,1,1,1]};
  let rejected;
  const run=after=>witnessedAdditions(grid,[255,255,255,255,255],[1,1,0,0,0],()=>false,after,unit,[2,2,1,2,2],null,r=>{rejected=r;});
  assert.equal(run(()=>true),null);
  assert.deepEqual(rejected.counts,{added:5,witnessed:2,alwaysOtherForeground:1});
  assert.equal(rejected.code,'insufficient-motion');assert.deepEqual(rejected.sample.cell,[3,0]);
  assert.equal(run(()=>false),null);assert.equal(rejected.code,'no-new-fill');assert.equal(rejected.sample,null);
});

test('confirmed stroke ends need both surviving controls; reversed local paths share the interval across transforms',()=>{
  const {d,roi,first,last}=damagedCurve(),[result]=contourCandidates(d,roi,unit,.05);
  for(const map of [unit,[0,-2.5,3,0,12,9]])for(const reverse of [false,true]){
    const local=p=>p.map(v=>at(invert(map),v));
    const [a,b]=reverse?[local(first.toReversed()),local(last.toReversed())]:[local(last),local(first)];
    const from=pts=>'M'+format(pts[0])+curveText(pts)+'L'+format(b[0])+curveText(b);
    const existing=from(a),joint=sharedOutline(existing,result.d,result,map);
    assert.ok(joint);assert.equal(joint.reversed,reverse);assert.ok(joint.neighborControlMaxError<1e-9);
    assert.ok(joint.d.startsWith(existing+' '));const parts=pathSegments(joint.d);
    const start=parts.findLastIndex(s=>s.type==='M');assert.deepEqual(parts[start].end,b.at(-1));assert.deepEqual(parts.at(-1).end,a[0]);
    const wrong=structuredClone(a);wrong[1][0]+=1;
    assert.equal(sharedOutline(from(wrong),result.d,result,map),null);
    assert.equal(sharedOutline(existing+'Z',result.d,result,map),null);
  }
});

test('confirmed native geometry can be reopened and removed, with undo and stale-edit protection',()=>{
  const {d,roi}=damagedCurve(),m=blankProject('Cloth',20,20);
  m.source.svg.push(['g',{id:'cloth'},['path',{id:'ink',d,fill:'black'}]],['rect',{id:'front',width:'7',height:'8'}]);
  const session=documentSession(m),rule={id:'seam',front:'front',back:'cloth',material:'ink',evidence:'source contact',roi,coverage:'material-contour'};
  const [candidate]=contourCandidates(d,roi,unit,.05),{d:updated,...evidence}=candidate;
  const report={schema:1,sourceRevision:m.revision,sourceHash:null,inputSha256:exposureFingerprint(m),rule,grid:{unitsPerPixel:.05},
    proposal:{id:'seam-completion',kind:'source-contour',target:'ink',beforeD:d,d:updated,evidence,inferred:true,backToMaterial:unit}};
  const cmd={op:'exposure.apply',candidate:report,note:'confirmed'};
  const forged=structuredClone(cmd);forged.candidate.proposal.d+=' M5 6Z';assert.throws(()=>session.dispatch(forged),/复算/);
  session.dispatch(cmd);const opened=documentSession(structuredClone(m));assert.equal(opened.index.get('ink')[1].d,updated);
  opened.dispatch({op:'attr',id:'ink',name:'d',value:updated+' M5 6Z'});
  assert.throws(()=>opened.dispatch({op:'exposure.remove',id:'seam'}),/又被编辑/);
  opened.dispatch({op:'undo'});opened.dispatch({op:'exposure.remove',id:'seam'});assert.equal(opened.index.get('ink')[1].d,d);
  opened.dispatch({op:'undo'});assert.equal(opened.index.get('ink')[1].d,updated);
  opened.dispatch({op:'redo'});assert.equal(opened.index.get('ink')[1].d,d);
});

test('subsequent edits to the paired authored stroke prevent partial removal of the repaired fill',()=>{
  const file=new URL('./examples/exposure-evidence/cloth/third-author/shared-outline/purple-skirt.svgrig.json',import.meta.url);
  const s=documentSession(JSON.parse(readFileSync(file,'utf8'))),r=s.model.exposures[0],o=r.contour.outline;
  s.dispatch({op:'attr',id:o.target,name:'d',value:o.d+' M20 21'});
  assert.throws(()=>s.dispatch({op:'exposure.remove',id:r.id}),/又被编辑/);
  assert.equal(s.index.get(r.rule.material)[1].d,r.contour.d);assert.equal(s.model.exposures.length,1);
  s.dispatch({op:'undo'});s.dispatch({op:'exposure.remove',id:r.id});
  assert.equal(s.index.get(o.target)[1].d,o.beforeD);assert.equal(s.index.get(r.rule.material)[1].d,r.contour.beforeD);
  s.dispatch({op:'undo'});assert.equal(s.index.get(o.target)[1].d,o.d);
});

test('a masked source span keeps both authored coordinates and an independently removable patch',()=>{
  const {d,roi}=damagedCurve(),m=blankProject('Sleeve',20,20);
  const attrs={id:'ink',d,fill:'orange',stroke:'black','stroke-width':'0.5'};
  m.source.svg.push(['g',{id:'cloth'},['path',attrs]],['rect',{id:'front',width:'10',height:'9'}]);
  const original=structuredClone(m.source.svg),session=documentSession(m);
  const rule={id:'seam',front:'front',back:'cloth',material:'ink',evidence:'one cubic',roi,
    coverage:'material-contour',contourMode:'source-span'};
  const [{d:repaired,...evidence}]=contourCandidates(d,roi,unit,.05,'source-span');
  const proposal={id:'seam-completion',kind:'source-contour',target:'ink',beforeD:d,d:repaired,evidence,inferred:true,
    backToMaterial:unit,paintBinding:{kind:'color'},spanWindow:[-1,-1,22,22]};
  const candidate={schema:1,sourceRevision:m.revision,sourceHash:null,inputSha256:exposureFingerprint(m),rule,
    grid:{unitsPerPixel:.05},proposal};
  const command={op:'exposure.apply',candidate,note:'single material'};
  for(const override of [{spanWindow:[0,0,0,1]},{paintBinding:{kind:'pattern'}},{outline:{target:'stroke'}}]){
    assert.throws(()=>session.dispatch({...command,candidate:{...candidate,proposal:{...proposal,...override}}}),/局部曲线/);
    assert.deepEqual(m.source.svg,original);
  }
  session.dispatch(command);
  const opened=documentSession(structuredClone(m)),remove={op:'exposure.remove',id:'seam'};
  assert.equal(opened.index.get('ink')[1].d,d);
  assert.equal(opened.index.get('ink')[1].mask,'url(#seam-completion-outside)');
  const patch=opened.index.get('seam-completion')[1];
  assert.equal(patch.mask,'url(#seam-completion-inside)');assert.equal(patch.d,repaired);
  opened.dispatch({op:'attr',id:patch.id,name:'d',value:repaired+' M1 3Z'});
  assert.throws(()=>opened.dispatch(remove),/又被编辑/);
  opened.dispatch({op:'undo'});opened.dispatch(remove);assert.deepEqual(opened.model.source.svg,original);
  opened.dispatch({op:'undo'});assert.deepEqual(opened.model.source.svg,m.source.svg);
  opened.dispatch({op:'redo'});assert.deepEqual(opened.model.source.svg,original);
});
