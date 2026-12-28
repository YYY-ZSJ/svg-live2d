import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {documentSession} from './model.mjs';
import {digestBase64} from './resource-digest.mjs';
import {resourceInfo} from './resource-commands.mjs';

const tree=['svg',{id:'canvas',viewBox:'0 0 20 20'},['style',{id:'paint'},'.sample { fill:url("assets/a.png") }'],['image',{id:'sheet','xlink:href':'assets/a.png'}]];
const fresh=()=>documentSession({format:'svg-live2d.studio',version:1,title:'资源',source:{svg:structuredClone(tree)},view:[0,0,20,20],
  rig:{parameters:{},surfaces:[],eyes:[],strands:[],occlusion:[],physics:[]},pose:{},animation:{duration:1,tracks:{}},revision:0,history:{cursor:0,entries:[]}});
const put={op:'resource-set',uri:'assets/a.png',mime:'image/png',data:'YWJj'};

test('SHA-256 agrees with Node native for empty, padded, multi-block and large byte strings',()=>{
  for(const size of [0,1,3,55,56,57,63,64,65,120,128,251,8192,1000000]) {
    const bytes=Buffer.from(Uint8Array.from({length:size},(_,i)=>(i*71+(i>>3))%256));
    assert.equal(digestBase64(bytes.toString('base64')),createHash('sha256').update(bytes).digest('hex'));
  }
  for(const data of ['AA===','not base64','aA=','a\nA='])assert.throws(()=>digestBase64(data));
});

test('resource commands preserve authoritative URI, associations, undo, digest validation and batch rollback',()=>{
  const s=fresh(),uri=put.uri;s.dispatch(put);const r=resourceInfo(s.model,uri);
  assert.deepEqual(r.references,['paint','sheet']);assert.equal(r.bytes,3);assert.equal(r.sha256,digestBase64('YWJj'));
  assert.throws(()=>s.dispatch({op:'resource-remove',uri}));assert.equal(s.model.revision,1);
  assert.throws(()=>s.dispatch({op:'batch',commands:[{...put,data:'YQ=='},{...put,sha256:'00'.repeat(32)}]}));
  assert.deepEqual(resourceInfo(s.model,uri),r);
  s.dispatch({...put,data:'YQ=='});const improved=s.model.resources[uri].sha256;s.dispatch({op:'undo'});assert.equal(resourceInfo(s.model,uri).sha256,r.sha256);
  s.dispatch({op:'redo'});assert.equal(resourceInfo(s.model,uri).sha256,improved);
  s.dispatch({...put,uri:'other.png'});s.dispatch({op:'resource-attach',id:'sheet',uri:'other.png'});assert.equal(s.index.get('sheet')[1]['xlink:href'],'other.png');
  s.dispatch({op:'batch',commands:[{op:'resource-attach',id:'sheet',uri:null},{op:'resource-remove',uri:'other.png'}]});
  assert.equal(Object.hasOwn(s.model.resources,'other.png'),false);s.dispatch({op:'undo'});assert.deepEqual(resourceInfo(s.model,'other.png').references,['sheet']);
  const corrupt=structuredClone(s.model);corrupt.resources[uri].data='';assert.throws(()=>documentSession(corrupt));
  const restored=documentSession(JSON.parse(JSON.stringify(s.model)));assert.deepEqual(resourceInfo(restored.model,uri),resourceInfo(s.model,uri));
});
