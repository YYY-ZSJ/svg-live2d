import fs from 'node:fs';
import {outputTemplate} from './storage.mjs';
import {renderDocument} from './release-document.mjs';
import {sceneFormat,newFilm,checkFilm,totalFrames} from './scene-model.mjs';

export function exportScene(input,file){
  const film=checkFilm(input.format===sceneFormat?input:newFilm(input));
  const {config,imports}=outputTemplate('scene');
  const html=renderDocument(config,imports,{FILM:film});
  fs.writeFileSync(file,html,{flag:'wx'});
  return {file,frames:totalFrames(film),fps:film.fps,shots:film.shots.length,models:film.models.length};
}
