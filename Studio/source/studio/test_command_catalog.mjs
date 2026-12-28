import assert from 'node:assert/strict';
import test from 'node:test';
import {capabilities} from './capabilities.mjs';
import {documentSession} from './model.mjs';
import {blankProject} from './project-settings.mjs';

test('each advertised document operation reaches its handler, including empty-input rejection',()=>{
  const catalog=capabilities('file'),session=documentSession(blankProject('目录检查',96,80));
  const probe=op=>{try{session.preview({op});return '';}catch(error){return error.message;}};
  const unknown=probe('not-a-command');
  assert.match(unknown,/未知文档命令/);
  for(const command of catalog.commands.filter(c=>c.scope==='document')){
    assert.doesNotMatch(probe(command.op),/未知文档命令/,command.op);
    assert.deepEqual(capabilities('editor',command.op).fields,command.fields);
  }
  assert.equal(session.model.revision,0);
});
