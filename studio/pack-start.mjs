import fs from 'node:fs';
import path from 'node:path';
import {documentSession} from './model.mjs';
import {prepareEdit} from './ai-task.mjs';
import {readSource} from './face-plan.mjs';
import {blankProject} from './project-settings.mjs';
import {home,pack} from './storage.mjs';

const example=name=>path.join(home,'examples',name);
const read=name=>JSON.parse(fs.readFileSync(example(name),'utf8'));
const portrait=readSource(example('face-plan.svg'));
portrait.title='巡夜猫';
const session=documentSession(portrait);
const recipe={head:read('face-plan.json'),...read('face-performance.json')};
const {command}=prepareEdit(session,recipe);
const labels={roll:'头部侧倾',open:'嘴部开合',blink:'双眼闭合',gazeX:'视线左右',gazeY:'视线上下'};
for(const change of command.commands){
  if(change.op==='param.set'&&labels[change.id])change.value.label=labels[change.id];
}
session.dispatch(command);
portrait.workspace={mode:'animation',time:.75,playing:false,selection:['portrait']};

const empty=blankProject('未命名工程',1280,720);
fs.writeFileSync(process.argv[2],pack(empty,'editor',false,[],portrait));
