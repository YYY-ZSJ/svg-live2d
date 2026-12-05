import test from 'node:test';
import assert from 'node:assert/strict';
import {cutBezier,segmentPoint} from './path-topology.mjs';
import {at,invert,unit} from './geometry.mjs';
import {pathSegments} from './path-data.mjs';
import {continuePolynomial,contourCandidates,witnessedAdditions} from './exposure-contour.mjs';
import {documentSession} from './model.mjs';
import {blankProject} from './project-settings.mjs';
import {exposureFingerprint} from './exposure-input.mjs';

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
  assert.equal(contourCandidates(d,roi,unit,.05,false)[0].newSpans,1);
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
