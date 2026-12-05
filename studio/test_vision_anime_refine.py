"""Check refusal, provenance and source-coordinate invariants of optional anime-candidate review."""
import unittest

import numpy as np
from vision_anime_axis import visible_axis
from vision_anime_limb import refine_limb


class MaterialRule(unittest.TestCase):
    def setUp(self):
        self.p={'id':'drawing','kind':'clothing','status':'candidate','confidence':.9,
                'observations':{'pixels':32,'resolvedLabelVotes':{'legwear':30}}}
        self.styles={'drawing':(np.array([50.,12.,8.]),[0,0])};self.face={'cheek':np.array([50.,13.,8.])}

    def with_prior(self,counts,face=None):
        other={'observations':{'votes':counts,'pixels':32}} if counts is not None else None
        return refine_limb(self.p,self.styles,self.face if face is None else face,other)

    def test_shoes_require_independent_votes_and_no_skin_paint_clash(self):
        self.assertEqual(self.with_prior({'right_shoe':26},face={})['proposed'],'accessory')
        self.assertEqual(self.with_prior({'right_shoe':26})['proposed'],'unknown')
        self.assertIsNone(self.with_prior({'right_shoe':5},face={}))

    def test_face_paint_with_second_evidence_and_explicit_refusal(self):
        self.assertEqual(self.with_prior({'right_arm':24})['proposed'],'skin')
        self.assertEqual(self.with_prior({'pants':26})['proposed'],'unknown')
        self.assertEqual(self.with_prior(None)['proposed'],'unknown')

    def test_only_eligible_materials_can_change(self):
        self.p['observations']['resolvedLabelVotes']={'topwear':32}
        self.assertIsNone(self.with_prior({'right_arm':26}))
        self.p['observations']['resolvedLabelVotes']={'legwear':32}
        self.p['status']='confirmed';self.assertIsNone(self.with_prior({'right_shoe':30}))


class MotionSections(unittest.TestCase):
    def test_window_is_local_and_svg_scale_preserves_terminals(self):
        m=np.zeros((100,100),bool);m[:60,20:26]=1;m[60:,70:90]=1
        coords=[0,0,100,100];a=visible_axis(np.flatnonzero(m),m.shape,coords,[12,10,35,55])['axis']
        self.assertEqual(a['root'],[23.0,10.5]);self.assertEqual(a['tip'],[23.0,54.5])
        b=visible_axis(np.flatnonzero(m),m.shape,[100,-20,200,200],[124,0,170,90])['axis']
        np.testing.assert_allclose(b['root'],np.array(a['root'])*2+[100,-20])
        c=visible_axis(np.flatnonzero(m),m.shape,coords,[12,10,35,55],[0,-1])['axis']
        self.assertEqual(c['root'],a['tip'])

    def test_no_unique_axis(self):
        m=np.zeros((100,100),bool);m[:,1:5]=1;m[:,20:24]=1
        for pix,roi in [(np.flatnonzero(m),[0,0,25,100]),(np.flatnonzero(m),[32,0,50,100]),
                        (np.arange(10000),[15,15,85,85])]:
            self.assertIsNone(visible_axis(pix,m.shape,[0,0,100,100],roi)['axis'])
        with self.assertRaises(ValueError):visible_axis(None,m.shape,[0,0,100,100],[0,0,10,12],[0,0])


if __name__=='__main__':unittest.main()
