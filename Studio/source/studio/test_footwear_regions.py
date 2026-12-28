"""Verify visible connectivity, handedness, independent supports and rest-space registration."""
import unittest
import numpy as np
from vision_footwear import MIN_BILATERAL_SHARE, MIN_DOMINANT_SHARE, MIN_VISIBLE, SIDE_MARGIN, REVIEWED_AXIS, reviewed_local_side
from vision_footwear_regions import missing_ankle_windows, paired_fields, propose_regions


class PairGeometry(unittest.TestCase):
    def setUp(self):
        self.mask = np.zeros((40,90),bool)
        self.labels = np.zeros((40,90,4),np.float32); self.labels[:]=[0,0,1,1]
        for a,b,col in [(5,22,[.01,.9,.04,1]),(56,72,[.9,.01,.04,1])]:
            self.mask[25:32,a+1:b-1]=True;self.labels[24:33,a:b]=col
        self.ankles={'left':{'xy':[61,24]},'right':{'xy':[16,24]}}

    def propose(self):
        fields=paired_fields(dict.fromkeys(('square','mirror'),self.labels),SIDE_MARGIN)
        return propose_regions(np.flatnonzero(self.mask),fields,self.ankles,32,[-10,8,180,80],MIN_VISIBLE,MIN_DOMINANT_SHARE,MIN_BILATERAL_SHARE)

    def test_two_islands_use_model_sides_and_svg_coordinates(self):
        r=self.propose();self.assertEqual(r['status'],'candidate')
        left,right=r['regions'];self.assertEqual(left['root'],[112,56]);self.assertEqual(left['side'],'left')
        self.assertEqual(left['box'],[102,56,134,74]);self.assertEqual(right['sourcePixels'],105)

    def test_one_connected_paint_cannot_be_arbitrarily_cut(self):
        self.mask[27:30,6:70]=True
        self.assertEqual(self.propose()['reason'],'need-two-separate-visible-islands')

    def test_ankle_mismatch_missing_and_connected_clothing_abstain(self):
        self.ankles['right'],self.ankles['left']=self.ankles['left'],self.ankles['right']
        self.assertEqual(self.propose()['reason'],'side-and-ankle-disagree')
        self.ankles.pop('left');self.assertEqual(self.propose()['reason'],'two-ankles-required')
        self.setUp();self.labels[:27,54:62]=[.9,.01,.04,1];self.labels[:5,35:58]=[.9,.01,.04,1]
        self.assertEqual(self.propose()['reason'],'shoe-context-exceeds-ankle-radius')

    def test_countervailing_view_abstains(self):
        self.labels[24:33,56:72]=[.04,.03,.9,1]
        self.assertEqual(self.propose()['reason'],'side-vote-not-unique-per-island')

    def test_missing_joints_locate_painted_votes_without_assigning_a_side_or_axis(self):
        ids=np.where(self.mask,7,0);ids[:,55:]*=2
        ids[27:30,11:14]=0
        eligible=[np.flatnonzero(ids)]
        views=dict.fromkeys(('square','mirror'),self.labels)
        def observe(excluded):
            return missing_ankle_windows(views,ids,{7:'shared',14:'tip'},eligible,excluded,[-10,8,180,80],MIN_VISIBLE)
        a,b=observe([])
        self.assertEqual({a['source'],b['source']},{'shared','tip'})
        for w in (a,b):
            x,y=w['pixel'];self.assertNotEqual(ids[y,x],0)
            self.assertEqual(w['point'],[2*x-10,2*y+8]);self.assertNotIn('side',w);self.assertNotIn('root',w)
        self.assertEqual([w['source'] for w in observe([np.flatnonzero(ids==14)])],['shared'])

    def test_reviewed_side_needs_two_marks_and_disjoint_distances_without_paired_negative_votes(self):
        ctx={'ankles':{s:{'basis':REVIEWED_AXIS} for s in ('left','right')},'ankleRadius':20}
        scores={v:{'left':.42,'right':.44} for v in ('square','mirror')};dist={'left':np.array([8,10]),'right':np.array([30,32])}
        self.assertEqual(reviewed_local_side(scores,dist,ctx)['side'],'left')
        self.assertIsNone(reviewed_local_side(scores,{**dist,'right':np.array([9,15])},ctx))
        self.assertIsNone(reviewed_local_side(scores,dist,{**ctx,'ankleRadius':9}))
        self.assertIsNone(reviewed_local_side(scores,dist,{**ctx,'ankles':{'left':ctx['ankles']['left']}}))
        self.assertIsNone(reviewed_local_side({v:{'left':.1,'right':.8} for v in scores},dist,ctx))


if __name__=='__main__':unittest.main()
