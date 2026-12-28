"""分场的画幅反查应服从实际演员时钟、遮挡和局部画布。"""
from pathlib import Path
import subprocess
from tempfile import TemporaryDirectory
import unittest

from verify_cli_cost import Calls, HERE, compact


SETUP = """
import {writeFileSync} from 'node:fs';
import {elbowLesson} from './example-elbow.mjs';
import {blankProject} from './project-settings.mjs';
import {newFilm,checkFilm,newActor} from './scene-model.mjs';
const sleeve=elbowLesson();
const a=sleeve.animation;
a.clips=[{id:'lift',duration:a.duration,tracks:structuredClone(a.tracks)}];
const film=newFilm(sleeve,{width:146,height:104,fps:10});
const first=film.shots[0],master=first.actors[0];
master.keys[0][1].scale=1;
master.offset=.4;
const next=structuredClone(first);
next.name='反向接入';
next.transition={kind:'dissolve',frames:4};
film.shots.push(next);
const solo=next.actors[0];
solo.clip='lift';
solo.offset=1;
next.actors.push({...structuredClone(solo),offset:0,overlay:{start:0,offset:1}});
const eye=blankProject('镜面',160,120);
eye.view=[5,8,160,120];
eye.source.svg[1].viewBox=eye.view.join(' ');
eye.source.svg.push(
  ['g',{id:'iris'},['ellipse',{cx:'102',cy:'64',rx:'6',ry:'9'}]],
  ['path',{id:'opening',opacity:'0',d:'M92 41h20v30H92Z'}]
);
film.models.push({...newFilm(eye).models[0],id:'eye'});
const mirrored=newActor(film,next,'eye');
mirrored.mirror=true;
mirrored.keys[0][1].scale=1;
next.actors.push(mirrored);
checkFilm(film);
writeFileSync(process.argv[1],JSON.stringify(film),{flag:'wx'});
"""


class ScenePickHits(unittest.TestCase):
    def test_mixed_clocks(self):
        with TemporaryDirectory() as temp:
            source=Path(temp)/"镜面.scene.json"
            subprocess.run(['node','--input-type=module','-e',SETUP,source],cwd=HERE,check=True,timeout=30)
            original=source.read_bytes()
            calls=Calls(source.parent,None)
            pick=dict(frame=26,pixels=[292,208],points=[[112,96],[2,2],[292,6]],hit=True)
            request=dict(source=source.name,focus=dict(pick=pick))
            response=calls.call('scene-plan','-',stdin=compact(request).encode())['focus']
            self.assertTrue(response['hit'])
            one,two,outside=response['samples']
            self.assertEqual([one['total'],two['total'],outside['state']],[4,4,'outside'])
            mirror,overlay,clip,master=one['candidates']
            self.assertEqual(mirror['point'],[101.75,64.25])
            self.assertEqual(mirror['hit']['target'],'opening')
            self.assertEqual(mirror['hit']['state'],'transparent')
            self.assertEqual(mirror['hit']['behind']['unnamed'],dict(parent='iris',at=[0],tag='ellipse'))
            self.assertEqual(two['candidates'][0]['hit'],dict(state='empty'))
            self.assertEqual([overlay['time'],overlay['clipTime'],clip['time'],master['time']],[0,1,1,0])
            self.assertEqual(overlay['hit'],clip['hit'])
            self.assertEqual([clip['hit']['target'],clip['hit']['skin']],['textile','woven'])
            self.assertEqual([master['hit']['target'],master['hit']['skin']],['seam','lining'])
            self.assertEqual(mirror['revision'],0)
            pick.update(detail='table')
            table=calls.call('scene-plan','-',stdin=compact(request).encode())['focus']
            self.assertEqual(table['pickCols'],['ref','point','hit'])
            for expected,row in zip(response['samples'],table['rows'],strict=True):
                data=dict(zip(table['cols'],row,strict=True))
                recovered=[dict(table['actors'][ref],point=point,hit=hit) for ref,point,hit in data['picks']]
                self.assertEqual(recovered,expected['candidates'])
            self.assertEqual(source.read_bytes(),original)
