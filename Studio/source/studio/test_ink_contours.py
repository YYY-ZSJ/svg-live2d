"""Independent edge, opacity, seam and colour checks for the optional contour proof."""
import unittest

import numpy as np
from PIL import Image

from ink_proof_contours import ContourProof,_adjoint,_edge_change
from ink_proof_raster import MaterialProof
from test_ink_proof import quad,FACES


def material(rgba):
    return MaterialProof(Image.fromarray(rgba),quad(*rgba.shape[1::-1]),FACES)


class ContourTest(unittest.TestCase):
    def test_transpose_including_border(self):
        # Compare with the explicit interpolation matrix, including repeated border samples.
        kernel=np.array([[1,0,0],[.75,.25,0],[.25,.75,0],[0,.75,.25],[0,.25,.75],[0,0,1]])
        values=np.arange(24,dtype=np.float32).reshape(6,4)
        np.testing.assert_allclose(_adjoint(values),kernel.T@values/2)

    def test_transparent_rgb_solid_interiors_and_edge_support(self):
        source=np.full((36,52,4),[200,0,200,0],np.uint8)
        source[1:33,:27]=[0,150,255,179]
        model=ContourProof(material(source))
        actual=np.asarray(model.draw(quad(26,18),(26,18)))
        np.testing.assert_array_equal(actual[1:16,:13],source[2:32:2,:26:2])
        ink=actual[:,:,3]>0
        self.assertFalse(actual[~ink].any())
        self.assertTrue(np.all(actual[ink,:3]==[0,150,255]))
        self.assertFalse(actual[:,14:].any())
        self.assertFalse(np.asarray(model.draw(quad(26,18)+100,(26,18))).any())

    def test_rotated_gaps_and_visible_frame_edges(self):
        # Two oblique colours with transparent gaps, cropped at the camera edges.
        y,x=np.mgrid[:94,:118]
        source=np.zeros((94,118,4),np.uint8)
        source[abs(x*.35-y+23)<1.8]=[10,80,250,147]
        source[(x>12)&(x<95)&(y>35)&(y<77)&(abs(x*.35-y+40)>1.5)]=[250,150,10,207]
        paint=material(source)
        proof=ContourProof(paint)
        size=(47,43)
        for angle in np.linspace(-.4,.4,9):
            u,v=np.cos(angle),np.sin(angle)
            points=(quad(59,47)-[30,24])@np.array([[u,v],[-v,u]])+[20,17]
            reference=np.asarray(paint.draw(points*2,(94,86)))[:,:,3]
            area=reference.reshape(43,2,47,2).mean((1,3))
            rendered=proof.draw(points,size)
            alpha=np.asarray(rendered)[:,:,3]
            self.assertEqual(int(alpha.sum()),round(area.sum()))
            self.assertFalse(alpha[area==0].any())
            self.assertTrue(np.all(alpha[area>=1]>=1))
            self.assertLessEqual(alpha.max(),source[:,:,3].max())
            self.assertTrue(np.all(alpha[area==207]==207))
            self.assertEqual(rendered.tobytes(),proof.draw(points,size).tobytes())

    def test_bands_match_a_single_edge_pass(self):
        rng=np.random.default_rng(47)
        rgba=rng.integers(0,256,(536,28,4),dtype=np.uint8)
        proof=ContourProof(material(rgba))
        low=rgba[:,:,3].reshape(134,4,7,4).mean((1,3)).astype(np.float32)
        expected=_edge_change(low,rgba[:,:,3].astype(np.float32),proof.peak)
        for channel,actual in zip(expected,proof._edges(quad(7,134),low)):
            np.testing.assert_array_equal(channel,actual)


if __name__=='__main__':unittest.main()
