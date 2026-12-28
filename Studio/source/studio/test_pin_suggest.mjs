import assert from 'node:assert/strict';
import test from 'node:test';
import {estimatePin,rankPaints} from './structure-pin-suggest.mjs';

function swatch(){
  const width=40,height=48,codes=new Uint32Array(width*height);
  const byCode=new Map([[7,{id:'a',code:7}],[11,{id:'b',code:11}]]);
  codes.fill(7);
  for(let j=8;j<20;j++)for(let i=9;i<12;i++)codes[j*width+i]=11;
  return {width,height,codes,byCode,view:[-100,200,80,96]};
}

test('rank visible paints by half-open overlap, penalize background, keep source coordinates',()=>{
  const input=swatch(),box=[-90,216,-74,240];
  const rows=rankPaints(input,box);
  assert.deepEqual(rows.map(r=>[r.id,r.inside,r.outside]),[['b',36,0],['a',60,1824]]);
  assert.equal(rows[0].overlap,36/96);
  assert.equal(rankPaints(input,[-81,217,-75,241])[0].inside,36);
  assert.deepEqual(rankPaints({...input,codes:new Uint32Array(1920)},box),[]);
  assert.throws(()=>rankPaints(input,[1,0,1,24]),/宽度/);
  assert.throws(()=>rankPaints(input,[-99,-70,-85,-65]),/采样点/);
});

test('pin a hanging strand at its upper terminal, independent of ID and image centre',()=>{
  const input=swatch(),axis=estimatePin(input,'b',{kind:'hair'});
  assert.deepEqual(axis,{root:[-79,218],tip:[-79,238]});
  const flipped=estimatePin(input,'b',{kind:'accessory'});
  assert.deepEqual(flipped,{root:axis.tip,tip:axis.root});
  const clipped=estimatePin(input,'b',{kind:'strand',region:[-90,228,-74,240]});
  assert.deepEqual(clipped,{root:[-79,229],tip:[-79,239]});
  assert.throws(()=>estimatePin(input,'g'),/单张/);
  assert.throws(()=>estimatePin(input,'b',{region:[-90,216,-74,220]}),/样本不足/);
});

test('fit an oblique support in a shifted non-square view',()=>{
  const sample=swatch();sample.codes.fill(0);
  for(let i=0;i<23;i++)sample.codes[(i+9)*sample.width+(i+3)]=7;
  const {root,tip}=estimatePin(sample,'a',{kind:'hair'});
  assert.deepEqual(root,[-91,221]);assert.deepEqual(tip,[-51,261]);
});
