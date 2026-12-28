import test from 'node:test';
import assert from 'node:assert/strict';
import {pickCommand} from './film-pick.mjs';

const film={project:"角色/Robin's.json",rate:59.94,width:852,height:480};
const cli="发片台/studio's/cli.mjs",points=[[17,26],[33,56]];

test('成片取点 · 主轴使用实际帧率，按需附加权重，不改变路径或原有测点',()=>{
  const cmd=pickCommand(cli,film,13,points,true);
  assert.equal(cmd,`'{"frame":[13,59.94],"pixels":[852,480],"points":[[17,26],[33,56]],"weights":true}' | node '发片台/studio''s/cli.mjs' ai '角色/Robin''s.json' pick -`);
  const crop={...film,view:[342,86,682,682]};
  assert.equal(pickCommand(cli,crop,13,points,true),cmd.replace('"weights"','"view":[342,86,682,682],"weights"'));
  assert.equal(pickCommand(cli,film,0,points,false),cmd.replace('[13,','[0,').replace(',"weights":true',''));
});

test('成片取点 · 分场以零起绝对帧查演员，按需查绘片，文件名保留引号',()=>{
  const scene={...film,byFrame:true};
  const cmd=pickCommand(cli,scene,13,points,false);
  assert.equal(cmd,`'{"source":"角色/Robin''s.json","focus":{"pick":{"frame":13,"pixels":[852,480],"points":[[17,26],[33,56]],"detail":"table"}}}' | node '发片台/studio''s/cli.mjs' scene-plan -`);
  assert.equal(pickCommand(cli,scene,13,points,true,true),cmd.replace('}}}',',"hit":true,"impact":true}}}'));
  assert.equal(pickCommand(cli,scene,13,points,false,true),cmd.replace('}}}',',"impact":true}}}'));
  assert.equal(pickCommand(cli,film,13,points,false,true),pickCommand(cli,film,13,points,false));
  assert.ok(!pickCommand(cli,scene,13,points.slice(0,1),false).includes('"detail"'));
  assert.equal(pickCommand(cli,scene,13,points,true),cmd.replace('}}}',',"hit":true}}}'));
});