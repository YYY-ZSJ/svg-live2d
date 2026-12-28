"""Two overlapping actors, including both unpainted pixels and fully occluded drawings."""
import json
from pathlib import Path
import subprocess
import tempfile
import unittest

from PIL import Image

from verify_cli_cost import Calls, HERE, compact


SETUP = """
import {writeFileSync} from 'node:fs';
import {blankProject} from './project-settings.mjs';
import {newFilm,checkFilm,newActor} from './scene-model.mjs';
function panel(name,x,color){
  const art=blankProject(name,120,80);
  art.source.svg.push(['rect',{id:name,x:String(x),width:'56',y:'15',height:'50',fill:color}]);
  return art;
}
const film=newFilm(panel('back',10,'#0000ff'),{width:120,height:80,fps:12});
const top=panel('front',42,'#ff0000');
top.source.svg.push(['rect',{id:'glass',x:'80',y:'68',width:'18',height:'8',fill:'#00ff00',opacity:'.5'}]);
film.models.push({...newFilm(top).models[0],id:'m2'});
const first=film.shots[0];
first.actors.push(newActor(film,first,'m2'));
for(const a of first.actors)a.keys[0][1].scale=1;
const second=structuredClone(first);
second.name='再入场';
second.actors.pop();
second.transition={kind:'dissolve',frames:3};
film.shots.push(second);
writeFileSync(process.argv[1],JSON.stringify(checkFilm(film)),{flag:'wx'});
"""


class SceneImpact(unittest.TestCase):
    def setUp(self):
        folder=tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.work=Path(folder.name)
        self.src=self.work/'灯.scene.json'
        subprocess.run(['node','--input-type=module','-e',SETUP,self.src],cwd=HERE,check=True)
        self.original=self.src.read_bytes()
        self.calls=Calls(self.work,None)

    def pick(self,query,*args,edits=(),fail=False):
        request=dict(source=self.src.name,edits=list(edits),focus=dict(pick=query))
        reply=self.calls.call('scene-plan','-',*args,stdin=compact(request).encode(),fail=fail)
        self.assertEqual(self.src.read_bytes(),self.original)
        return reply if fail else reply['focus']

    def test_occluded_hit_and_fork(self):
        query=dict(frame=2,pixels=[120,80],points=[[50,30],[16,40],[85,20],[8,3],[120,12]],hit=True,impact=True)
        full=self.pick(query,'--sheet','proof.png')
        self.assertEqual(full['impact'],dict(supersample=1,transparent=False,actors=2))
        both,left,right,empty,outside=full['samples']
        self.assertEqual([c['hit']['target'] for c in both['candidates']],['front','back'])
        for sample,values in [(both,[255,0]),(left,[0,255]),(right,[255,0]),(empty,[0,0]),(outside,[])]:
            self.assertEqual([c['delta'] for c in sample['candidates']],values)
        self.assertEqual(both['rgba'],[255,0,0,255])
        self.assertEqual(empty['rgba'],[255,255,255,255])
        self.assertIsNone(outside['rgba'])
        with Image.open(self.work/'proof.png') as proof:
            for row in full['samples'][:-1]:
                x,y=row['point']
                self.assertEqual(list(proof.getpixel((40+x,10+y))),row['rgba'][:3])
        edit=dict(shot=0,actor=1,model='m2',fork='green',
                  do=dict(revision=0,paint=[dict(id='front',attrs=dict(fill='#00ff00'))]))
        brief=self.pick(dict(query,detail='table'),'after.scene.json','--model','green.json',edits=[edit])
        self.assertEqual(brief['pickCols'],['ref','point','hit','delta'])
        self.assertEqual(brief['cols'][-1],'rgba')
        self.assertEqual(brief['rows'][0][-1],[0,255,0,255])
        self.assertEqual([c[-1] for c in brief['rows'][0][5]],[255,0])
        self.assertEqual(len(brief['actors']),2)
        self.calls.call('undo','green.json')
        restored=json.loads((self.work/'green.json').read_bytes())
        self.assertEqual(restored['source'],json.loads(self.original)['models'][1]['model']['source'])
        self.pick(query,'--model','bad.json',fail=True)
        second=dict(edit,shot=1,actor=0,model='m1',fork='other',
                    do=dict(revision=0,paint=[dict(id='back',attrs=dict(fill='#00aaff'))]))
        self.pick(query,'bad.scene.json','--model','bad.json',edits=[edit,second],fail=True)
        self.assertFalse((self.work/'bad.scene.json').exists())
        self.assertFalse((self.work/'bad.json').exists())

    def test_transparent_and_dissolve(self):
        query=dict(frame=2,pixels=[60,40],points=[[43,35],[0,1]],impact=dict(transparent=True,supersample=2))
        data=self.pick(query,'--sheet','glass.png')
        glass,void=data['samples']
        self.assertEqual(glass['rgba'][:3],[0,255,0])
        alpha=glass['rgba'][3]
        self.assertLessEqual(abs(alpha-128),1)
        self.assertEqual([c['delta'] for c in glass['candidates']],[alpha,0])
        self.assertEqual(void['rgba'],[0,0,0,0])
        # Three candidates but the older shot's blue actor is behind opaque red.
        query=dict(frame=46,points=[[50,30]],impact=True)
        row=self.pick(query)['samples'][0]
        self.assertEqual([c['shot'] for c in row['candidates']],[1,0,0])
        changes=[c['delta'] for c in row['candidates']]
        self.assertEqual(changes[2],0)
        # With a half dissolve the unoccupied part is filled white before MP4
        # encoding. Recover both actual deltas from separate edited films.
        for i,(shot,actor,local) in enumerate([(1,0,1),(0,1,46)]):
            name=f'omit{i}.png'
            edit=dict(shot=shot,actor=actor,frame=local,opacity=0)
            self.pick(dict(query,impact=False),'--sheet',name,edits=[edit])
            with Image.open(self.work/name) as ref:
                omitted=ref.getpixel((90,40))
            expected=max(abs(a-b) for a,b in zip(row['rgba'][:3],omitted))
            self.assertIn(expected,(127,128))
            self.assertEqual(changes[i],expected)
        page=self.pick(dict(query,cursor=2,limit=1))
        self.assertEqual(page['impact']['actors'],1)
        self.assertEqual(page['samples'][0]['candidates'][0]['delta'],0)
        self.assertEqual(page['samples'][0]['rgba'],row['rgba'])
