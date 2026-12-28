"""Check the exported PNGs rather than the arrays used by the renderer."""
import json
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest

import numpy as np
from PIL import Image

from ink_proof import proof_stage
from ink_proof_check import check
from ink_proof_contours import _quantize
from test_export_media import setup


class InkCheckTest(unittest.TestCase):
    def setUp(self):
        temp=tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.proof,self.reference=[Path(temp.name)/name for name in ('low','high')]
        self.name='ink-000000.png'
        self.info=dict(identity='model',surface='paint',stroke=None,grid='mesh',materialWidth=32,
                       sourceAlphaPeak=128,fps=24,duration=1,frames=[dict(file=self.name,time=0)])
        self.low=np.zeros((8,16,4),np.uint8)
        self.low[:,5:9]=[10,60,200,128]
        self.low[1,9]=[10,60,200,1]
        self.high=self.low.repeat(2,axis=0).repeat(2,axis=1)
        for folder,scale,rgba in ((self.proof,1,self.low),(self.reference,2,self.high)):
            folder.mkdir()
            info=dict(self.info,width=16*scale,height=8*scale,contour=scale==1)
            (folder/'ink-proof.json').write_text(json.dumps(info),encoding='utf8')
            Image.fromarray(rgba).save(folder/self.name)

    def test_exact_ref_and_subunit(self):
        report=check(self.proof,self.reference)
        self.assertTrue(report['coverageChecks'])
        self.assertEqual((report['alphaL1'],report['premultipliedRGBL1']),(0,0))
        self.high[0,0]=[10,60,200,1]
        Image.fromarray(self.high).save(self.reference/self.name)
        report=check(self.proof,self.reference)
        self.assertTrue(report['coverageChecks'])
        self.assertEqual(report['subunitRoundedAway'],1)
        self.assertGreater(report['premultipliedRGBL1'],0)

    def test_reject_lost_ink_new_pixels_and_hidden_colours(self):
        self.low[1,9]=0
        self.low[1,10]=[10,60,200,1]
        self.low[3,0]=[210,120,80,0]
        Image.fromarray(self.low).save(self.proof/self.name)
        report=check(self.proof,self.reference)
        self.assertEqual(report['maxAlphaUnits'],0)
        self.assertFalse(report['coverageChecks'])
        for key in ('lost','added','transparentRGB'):
            self.assertEqual(report[key],1)

    def test_reject_solid_and_total_alpha_changes(self):
        self.low[4,6,3]=130
        self.low[5,6,3]=127
        Image.fromarray(self.low).save(self.proof/self.name)
        report=check(self.proof,self.reference)
        self.assertFalse(report['coverageChecks'])
        self.assertEqual((report['maxAlphaUnits'],report['abovePeak'],report['changedSolid']),(1,1,2))

    def test_reject_mismatched_inputs_and_unexpected_paths(self):
        for fields in (dict(identity='other'),dict(width=33),dict(stroke='other'),dict(fps=30),
                       dict(frames=[dict(file='../other.png',time=0)])):
            for folder,scale in ((self.proof,1),(self.reference,2)):
                info=dict(self.info,width=16*scale,height=8*scale,contour=scale==1)
                if scale==2 or 'frames' in fields:info.update(fields)
                (folder/'ink-proof.json').write_text(json.dumps(info),encoding='utf8')
            with self.assertRaises(ValueError):check(self.proof,self.reference)


class InkCommandTest(unittest.TestCase):
    def test_one_call_creates_independent_reference_and_checked_loop(self):
        with tempfile.TemporaryDirectory() as folder:
            root=Path(folder)
            project=setup(root)
            output=root/'proof'
            command=[sys.executable,'-B','-X','utf8',str(Path(__file__).with_name('ink_proof.py')),str(project),
                     str(output),'--surface','cloth','--stroke','fabric','--width','96','--material-width','192',
                     '--fps','2','--contour','--check']
            result=subprocess.run(command,capture_output=True,encoding='utf8')
            self.assertEqual(result.returncode,0,result.stderr+result.stdout)
            receipt=json.loads(result.stdout)
            self.assertEqual(receipt.pop('uncoveredSourcePixels'),0)
            self.assertEqual(receipt,check(output,output/'reference'))
            self.assertEqual(receipt,json.loads((output/'coverage-check.json').read_bytes()))
            self.assertEqual(receipt['frames'],3)
            self.assertEqual((output/'ink-000000.png').read_bytes(),(output/'ink-000002.png').read_bytes())
            self.assertNotEqual((output/'ink-000000.png').read_bytes(),(output/'ink-000001.png').read_bytes())


class InkQuantizationTest(unittest.TestCase):
    def test_keep_visible_units_and_limit_rounding_to_edge(self):
        values=np.array([0.,0.,1.,4.,10.])
        reference=np.array([0.,1.,1.,3.,10.])
        actual=_quantize(values,reference,10)
        np.testing.assert_array_equal(actual,reference)

    def test_reject_other_material_scales_before_opening_browser(self):
        with self.assertRaisesRegex(ValueError,'两倍'):
            with proof_stage(None,None,'paint',None,16,16,contour=True):
                self.fail('invalid scale reached the renderer')


if __name__=='__main__':unittest.main()
