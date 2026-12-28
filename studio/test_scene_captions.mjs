import test from 'node:test';
import assert from 'node:assert/strict';
import {newFilm,newShot,checkFilm,shotStart} from './scene-model.mjs';
import {filmHistory,changeCanvas,reorderShot} from './scene-edit.mjs';
import {captionSpans,parseCaptions,subtitleFile} from './scene-captions.mjs';

function film(){
  const f=newFilm(null,{fps:24});
  f.shots=[newShot(f,'甲',24),newShot(f,'乙',24)];
  f.shots[1].transition={kind:'dissolve',frames:8};
  f.shots[0].captions=[{start:10,end:23,text:'晚安，\n月亮。'}];
  f.shots[1].captions=[{start:2,end:20,text:'A < B & 星辰'}];
  f.captions=[{start:20,end:38,text:'[铃音]'}];
  return checkFilm(f);
}
const at=(f,n)=>captionSpans(f).find(r=>r.start<=n&&n<r.end)?.text??'';

test('交叠字幕可同时显示，移动分场只移动本幕的字',()=>{
  const f=film();
  assert.equal(at(f,19),'晚安，\n月亮。\nA < B & 星辰');
  assert.equal(at(f,20),'晚安，\n月亮。\nA < B & 星辰\n[铃音]');
  assert.equal(at(f,23),'A < B & 星辰\n[铃音]');
  const h=filmHistory(f);
  h.edit(next=>reorderShot(next,0,'down'));
  assert.equal(at(h.film,2),'A < B & 星辰');
  assert.equal(at(h.film,20),'[铃音]');
  assert.equal(at(h.film,38),'晚安，\n月亮。');
  h.undo();
  assert.equal(h.film,f);
});

test('SRT / VTT 跨幕截取从零起算，三种分数帧率重开时每帧文字一致',()=>{
  for(const fps of ['24000/1001','30000/1001','60000/1001']){
    const f=film();
    changeCanvas(f,960,540,fps);
    checkFilm(f);
    const first=shotStart(f,1)+f.shots[1].captions[0].start;
    assert.equal(first,Math.round(18*f.fps/24));
    const from=first-1,to=Math.round(32*f.fps/24);
    for(const ext of ['srt','vtt']){
      const file=subtitleFile(f,ext,from,to);
      assert.ok(file.includes('A &lt; B &amp; 星辰'));
      const captions=parseCaptions('\uFEFF'+file.replaceAll('\n','\r\n'),f.fps);
      assert.equal(captions[0].start,0);
      assert.equal(captions.at(-1).end,to-from);
      for(let i=from;i<to;i++)assert.equal(at(f,i),captions.find(c=>c.start<=i-from&&i-from<c.end)?.text);
    }
  }
});

test('纯文字导入保留字面符号，拒绝标签、错时、越界、同轨覆盖和空字幕',()=>{
  const vtt='WEBVTT\n\nNOTE 测试\n\ncue 2\n00:00.250 --> 00:00.750\n&lt;文字&gt; &amp; A\n第二行\n';
  assert.deepEqual(parseCaptions(vtt,24),[{start:6,end:18,text:'<文字> & A\n第二行'}]);
  for(const s of [vtt.replace('cue 2','STYLE\n::cue {color: red}'),vtt.replace('.750','.250'),
    vtt.replace('.750','.750 line:3'),vtt.replace('第二行','<i>第二行</i>'),'WEBVTT\n\n','1\n00:00:01,000 --> 00:00:02,000\n']){
    assert.throws(()=>parseCaptions(s,24),/字幕|文字|样式/);
  }
  const h=filmHistory(film());
  assert.throws(()=>h.edit(f=>f.captions.push({start:37,end:40,text:'重叠'})),/交叠/);
  assert.throws(()=>h.edit(f=>f.shots[1].captions[0].end=25),/字幕/);
  assert.throws(()=>h.edit(f=>f.captionStyle={color:'#123'}),/字幕/);
  assert.throws(()=>h.edit(f=>changeCanvas(f,960,540,1)),/帧率|区间|转场/);
  assert.equal(h.canUndo,false);
  assert.throws(()=>subtitleFile(h.film,'srt',0,6),/没有字幕/);
});
