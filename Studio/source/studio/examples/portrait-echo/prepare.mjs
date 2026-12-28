// 从同一份署名原画重建。首次造型和以后换动作分开计量。
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {mkdirSync,readFileSync,writeFileSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {paintCommands} from './ink.mjs';
import {checkLids} from './check.mjs';

const [destination,flag,...rest]=process.argv.slice(2);
if(!destination||destination.startsWith('--')||(flag&&flag!=='--tokens')||rest.length)
  throw Error('请指定新的输出目录，可选 --tokens 单独计量');
const studio=fileURLToPath(new URL('../../',import.meta.url));
const drawing=join(studio,'examples','continuation-evidence','manual-surface-span','xox.svg');
const fingerprint=createHash('sha256').update(readFileSync(drawing)).digest('hex');
assert.equal(fingerprint,'f191119ab1b6401866069d9a49c6cba2343d93f62751902c513bf45c4c7830ef','原稿不同，请先核对绘片与坐标');
const out=resolve(destination);
mkdirSync(out);
const save=(name,data)=>writeFileSync(join(out,name),JSON.stringify(data),{flag:'wx'});

function run(...args){
  const meter=flag==='--tokens';
  const entry=meter?['-B','-X','utf8',join(studio,'verify_cli_cost.py'),'--tokens',...(args[1]==='do'?['--recipe']:[]),'meter']
    :[join(studio,'cli.mjs')];
  const result=spawnSync(meter?'python':process.execPath,[...entry,'ai',...args],{
    cwd:out,encoding:'utf8',env:{...process.env,PYTHONUTF8:'1'}
  });
  if(result.status!==0)throw Error(result.stderr||result.stdout||String(result.error||result.status));
  const report=JSON.parse(result.stdout);
  console.log(result.stdout.trim());
  return report;
}

// layer14 是背景。其余按原有顺序归组，保留两个高光滤镜与衣带。
const members=[4,5,6,7,8,9,10,11,13,17,2,3,16].map(n=>'layer'+n);
save('group.json',{ops:[{op:'group',id:'portrait',members}]});
run(drawing,'do','group.json','--out','base.svgrig.json','--brief');
const script=JSON.parse(readFileSync(new URL('acting.json',import.meta.url)));
script.ops=paintCommands();
save('act.json',script);
save('views.json',{region:script.region,times:script.times});
save('audit.json',{fps:script.sculpt.check.fps});
const work='echo.svgrig.json';
run('base.svgrig.json','do','act.json','--out',work,'--html','edit.html','--player','play.html','--brief');

// 整段超过一次预检容纳的时刻数。保留 60 Hz 并补查前段，局部只提交三个关键形。
const {target,forms:{turn,trail,returnHair},check}=script.sculpt;
save('check.json',{sculpt:{target,forms:{turn,trail,returnHair},check:{fps:check.fps,from:0,to:check.from}}});
run(work,'do','check.json','--brief');
const motion=run(work,'motion','--out','echo.motion.json');
assert.deepEqual(motion.losses,[]);
save('reset.json',{timeline:{reset:true,duration:4,loop:false}});
run(work,'do','reset.json','--out','actor.svgrig.json','--brief');
save('replay.json',{timeline:{reset:true,fromKeys:true},keys:{from:'echo.motion.json'}});
run('actor.svgrig.json','do','replay.json','--out','replay.svgrig.json','--brief');
const original=JSON.parse(readFileSync(join(out,work)));
const replay=JSON.parse(readFileSync(join(out,'replay.svgrig.json')));
for(const key of ['source','rig','animation','pose','view'])assert.deepEqual(original[key],replay[key],key);
console.log(JSON.stringify({replayed:true,lidFrames:checkLids(original,check.fps)}));
const quiet=JSON.parse(readFileSync(new URL('quiet.json',import.meta.url)));
save('quiet.json',quiet);
run('actor.svgrig.json','do','quiet.json','--out','quiet.svgrig.json','--brief');
