"""在实际暂停姿态查询，用返回的点或匿名地址直接回编。"""
from pathlib import Path
import subprocess
from tempfile import TemporaryDirectory
import unittest

from verify_cli_cost import Calls, HERE


SETUP = """
import {writeFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {elbowLesson} from './example-elbow.mjs';
import {blankProject} from './project-settings.mjs';
import {indexTree} from './document-read.mjs';
const eye=blankProject('透过开口',160,120);
eye.source.svg.push(
  ['g',{id:'iris'},['g',{},['ellipse',{cx:'80',cy:'60',rx:'22',ry:'29'}]]],
  ['path',{id:'opening',opacity:'0',d:'M35 20h90v80H35Z'}],
  ['path',{id:'veil',d:'M5 10h10v10H5Z'}]
);
eye.rig.composites=[{id:'light',target:'veil',alpha:0,alphaMode:'atop',mode:'multiply'}];
const bare=elbowLesson();
delete indexTree(bare.source.svg).get('textile')[1].id;
for(const [name,model] of [['eye',eye],['cloth',elbowLesson()],['bare',bare]])
  writeFileSync(resolve(process.argv[1],name+'.json'),JSON.stringify(model),{flag:'wx'});
"""


class FramePick(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        temp=TemporaryDirectory()
        cls.addClassCleanup(temp.cleanup)
        cls.folder=Path(temp.name)
        subprocess.run(['node','--input-type=module','-e',SETUP,cls.folder],cwd=HERE,check=True,timeout=30)

    def setUp(self):
        self.calls=Calls(self.folder,None)

    def test_moving_fabric(self):
        def at(frame):
            return self.calls.call('ai','cloth.json','pick',dict(
                frame=[frame,'60000/1000'],pixels=[292,208],points=[[112,96],[2,2],[292,12]]))
        source=self.folder/'cloth.json'
        original=source.read_bytes()
        self.assertEqual(at(0)['rows'][0][1:4],['hit','seam','lining'])
        pose=at(60)
        a,b,c=pose['rows']
        self.assertEqual([a[1:4],b[1],c[1]],[['hit','textile','woven'],'empty','outside'])
        self.assertEqual(a[4],[56.25,48.25])
        direct=self.calls.call('ai','cloth.json','pick',dict(at=pose['at'],points=[a[4],[0,0]],weights=True))
        self.assertEqual(direct['rows'][0][1:4],a[1:4])
        weights=self.calls.call('ai','cloth.json','weights',dict(at=pose['at'],id=a[3],pick=a[4]))
        self.assertEqual(direct['rows'][0][-1]['weights'],weights['weights'])
        self.assertIsNone(direct['rows'][1][-1])
        self.assertAlmostEqual(weights['weights']['lower'],.5294071,places=6)
        self.assertEqual(original,source.read_bytes())

    def test_crop_and_pixel_center(self):
        # Same material as in the full 292 by 208 export, now viewed through
        # a square camera on the sleeve. The saved art stays in its own space.
        source=self.folder/'cloth.json'
        original=source.read_bytes()
        request=dict(frame=[60,60],pixels=[80,80],view=[41,32,40,40],points=[[30,32]],weights=True)
        result=self.calls.call('ai',source.name,'pick',request)
        hit=dict(zip(result['cols'],result['rows'][0]))
        self.assertEqual(hit['stage'],[56.25,48.25])
        self.assertEqual([hit['target'],hit['skin']],['textile','woven'])
        self.assertAlmostEqual(hit['influence']['weights']['lower'],.5294071,places=6)
        self.assertEqual(source.read_bytes(),original)

    def test_unnamed_mesh_child(self):
        pose=self.calls.call('ai','bare.json','pick',dict(at=1,points=[[56.25,48.25]]))
        hit=dict(zip(pose['cols'],pose['rows'][0]))
        self.assertEqual(hit['skin'],'woven')
        self.assertEqual(hit['unnamed'],dict(parent='sleeve',at=[0],tag='rect'))

    def test_transparent_control_and_composited_source(self):
        def check(name):
            result=self.calls.call('ai',name,'pick',dict(
                at=0,points=[[80,60],[36,29],[12,15]],detail='table'))
            return result['revision'],[dict(zip(result['cols'],r)) for r in result['rows']]
        revision,(one,two,three)=check('eye.json')
        self.assertEqual([one['state'],one['target']],['transparent','opening'])
        ref=one['behind']['unnamed']
        self.assertEqual(ref,dict(parent='iris',at=[0,0],tag='ellipse'))
        self.assertIsNone(two['behind'])
        self.assertEqual([three['state'],three['target']],['transparent','veil'])
        command=dict(revision=revision,identify=[dict(ref,id='pupil')])
        self.calls.call('ai','eye.json','do',command,'--out','named.json')
        self.assertEqual(check('named.json')[1][0]['behind']['target'],'pupil')
        self.calls.call('undo','named.json')
        self.assertEqual(check('named.json')[1][0]['behind']['unnamed'],ref)

    def test_invalid_position_or_paint_evidence(self):
        for change in [dict(view=[2,2,10,8],at=0),dict(view=[2,2,0,8],pixels=[88,88],at=0),dict(frame=[1,0]),dict(frame=[0,300]),dict(frame=[-1,60]),
                       dict(frame=[0,24],at=0),dict(at=0,under='iris'),dict(weights=True),dict(at=0,weights=1),dict(pixels=[100,100]),
                       dict(at=0,pixels=[50,80],side=128),dict(frame=[9999,60]),
                       dict(at=0,points=[[.5,1]],pixels=[50,80]),dict(at=0,pixels=[-2,50])]:
            with self.subTest(change):
                self.calls.call('ai','eye.json','pick',{'points':[[0,0]],**change},fail=True)
        self.calls.call('ai','eye.json','pick',dict(at=0,points=[[3,4]]),'--report','wrong.json',fail=True)
        self.assertFalse((self.folder/'wrong.json').exists())


if __name__=='__main__':
    unittest.main()
