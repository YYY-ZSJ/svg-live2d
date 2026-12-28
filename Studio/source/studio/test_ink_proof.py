"""Material sampling, alpha bounds and animation checks for the stand-alone proof."""
import json
from pathlib import Path
import tempfile
import unittest

import numpy as np
from PIL import Image
from ink_proof import proof_stage,ticks
from ink_proof_raster import MaterialProof
from observe import browser_for,pack,sync_playwright
from test_export_media import setup
from test_visible_ink_motion import group_with_id


def quad(w,h):
    return np.array([[0,0],[w,0],[w,h],[0,h]])


FACES=[[0,1,2],[0,2,3]]


class Proof(unittest.TestCase):
    def test_identity_and_mirror(self):
        rng=np.random.default_rng(2026)
        src=rng.integers(0,256,(217,325,4),dtype=np.uint8)
        src[src[:,:,3]==0]=0
        size=src.shape[1::-1]
        model=MaterialProof(Image.fromarray(src),quad(*size),FACES)
        self.assertEqual(model.uncovered,0)
        np.testing.assert_array_equal(np.asarray(model.draw(quad(*size),size)),src)
        np.testing.assert_array_equal(np.asarray(model.draw(quad(*size)[[1,0,3,2]],size)),src[:,::-1])

    def test_no_ringing_or_color_leak(self):
        paint=np.full((12,12,4),[255,19,20,0],np.uint8)
        paint[3:9,3:9]=[0,157,255,110]
        rest=quad(12,12)
        model=MaterialProof(Image.fromarray(paint),rest,FACES)
        for delta in [.1,.25,.5,.8]:
            frame=np.asarray(model.draw(rest*4+delta,(48,48)))
            self.assertEqual(frame[:,:,3].max(),110)
            self.assertFalse(frame[frame[:,:,3]==0].any())
            self.assertTrue((frame[frame[:,:,3]>0,:3]==[0,157,255]).all())
            self.assertEqual(np.count_nonzero(frame[:10,:,:]),0)
            positions=(np.arange(48)+.5-delta)/4
            solid=(positions>=3.5)&(positions<=8.5)
            self.assertEqual(frame[:,:,3][np.outer(solid,solid)].min(),110)

    def test_disconnected_translucent_strokes(self):
        src=np.zeros((173,274,4),np.uint8)
        src[27:94,41:64]=[85,7,50,100]
        src[60:132,184:231]=[130,143,48,221]
        uv=quad(274,173)
        a=MaterialProof(Image.fromarray(src),uv,FACES)
        b=MaterialProof(Image.fromarray(src),uv,[[1,2,3],[1,3,0]])
        poses=uv*1.5+[.75,-14]
        x=np.asarray(a.draw(poses,(400,256)))
        y=np.asarray(b.draw(poses,(400,256)))
        np.testing.assert_array_equal(x,y)
        self.assertEqual(x[:,:150,3].max(),100)
        self.assertEqual(x[:,150:,3].max(),221)

    def test_outside_coverage(self):
        source=Image.new('RGBA',(40,22),(0,0,0,180))
        partial=MaterialProof(source,quad(36,22),FACES)
        self.assertEqual(partial.uncovered,88)
        self.assertRaises(ValueError,MaterialProof,source,quad(20,20)+80,FACES)
        self.assertRaises(ValueError,MaterialProof,Image.new('RGBA',(3,3)),quad(3,3),FACES)

    def test_inclusive_grid_and_bad_times(self):
        self.assertEqual(list(ticks(2,0,2,24)),[i/24 for i in range(49)])
        self.assertEqual(list(ticks(2,.2,None,None)),[.2])
        for args in [(2,-.1,None,24),(2,0,2.2,24),(2,0,1,None),(2,0,1,-24)]:
            self.assertRaises(ValueError,list,ticks(*args))

    def test_translated_source_entering_both_frame_edges(self):
        with tempfile.TemporaryDirectory() as folder,sync_playwright() as api,browser_for(api) as browser:
            root=Path(folder)
            src=setup(root)
            m=json.loads(src.read_bytes())
            html=root/'move.html'
            for dx in [0,85,-85]:
                group_with_id(m['source']['svg'],'cloth')[1]['transform']=f'translate({dx},0)'
                m['rig']['forms'][0]['keys'][0]['value']['offsets']=[[-dx,0]]*5
                src.write_text(json.dumps(m),encoding='utf8')
                pack(src,html)
                with proof_stage(browser,html,'cloth','fabric',192,192) as (settings,draw):
                    self.assertEqual(settings['uncoveredSourcePixels'],0)
                    image=np.asarray(draw(.5)[0])
                    if not dx:base=image
                    else:np.testing.assert_array_equal(image,base)

    def test_mask_gradient_and_fold(self):
        with tempfile.TemporaryDirectory() as folder,sync_playwright() as api,browser_for(api) as browser:
            root=Path(folder)
            src=setup(root)
            html=root/'stage.html'
            pack(src,html)
            with proof_stage(browser,html,'cloth','fabric',192,192) as (options,draw):
                self.assertEqual(options['uncoveredSourcePixels'],0)
                base=np.asarray(draw(0)[0])
                bent=np.asarray(draw(.5)[0])
                self.assertEqual(base[60,96,3],0)
                self.assertGreater(np.count_nonzero(base!=bent),200)
                np.testing.assert_array_equal(base,np.asarray(draw(1)[0]))
                self.assertRaises(ValueError,draw,-.01)
            model=json.loads(src.read_bytes())
            model['rig']['forms'][0]['keys'][0]['value']['offsets'][4]=[90,0]
            src.write_text(json.dumps(model),encoding='utf8')
            pack(src,html)
            with proof_stage(browser,html,'cloth',None,192,192) as (_,draw):
                self.assertRaisesRegex(Exception,'折叠|退化',draw,.5)


if __name__=='__main__':unittest.main()
