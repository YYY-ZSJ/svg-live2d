import fs from 'node:fs';
import path from 'node:path';
import {browserImports,home} from './storage.mjs';
import {renderDocument} from './release-document.mjs';
import {labProject,openTake,repairTake} from './take-lab-model.mjs';

const read=name=>fs.readFileSync(path.join(home,name),'utf8');
const example=name=>JSON.parse(read('examples/'+name+'.json'));

export function takeLabDocument(model,frames,repair){
  const profile={frames,repair};
  if(model===undefined){
    profile.example={svg:read('examples/face-plan.svg'),head:example('face-plan')};
    if(frames===undefined){
      const request=example('face-repair');
      profile.frames=example('face-marked-take');
      profile.repair=repair??request.performance.repair;
      if(repair===undefined)profile.at=request.expect[0].at;
    }
  }else{
    model=labProject(model);
    if(frames!==undefined){
      const take=openTake(model,frames);
      if(repair!==undefined)repairTake(take,repair);
    }else if(repair!==undefined)throw Error('返修需要提供原始录制');
  }
  const {imports}=JSON.parse(browserImports('take-lab-page.mjs'));
  const template=read('take-lab.html').replace('__CSS__',()=>read('stream.css'));
  return renderDocument({template,modules:Object.keys(imports)},imports,{MODEL:model??null,PROFILE:profile});
}
