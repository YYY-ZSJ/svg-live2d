"""Prevent a shared or unwitnessed source paint from being bound to one guessed foot."""
import unittest
import numpy as np
from vision_footwear import evaluate_paint


class FootwearOwnership(unittest.TestCase):
    def setUp(self):
        self.channels=np.empty((12,12,4),dtype=np.float32)
        self.channels[:]=[.82,.03,.1,1]
        self.context={'ankles':{'left':{'xy':[3,5]},'right':{'xy':[50,5]}},'ankleRadius':18}

    def decision(self,face=None):
        views=dict.fromkeys(('original','square','mirror'),self.channels)
        return evaluate_paint(np.arange(144),(12,12),views,self.context,face)

    def test_one_and_both_feet_on_the_same_source(self):
        self.assertEqual(self.decision()['sideHypothesis'],'left')
        self.channels[:,8:,:2]=[.01,.85]
        review=self.decision()
        self.assertEqual(review['decision'],'shoe')
        self.assertIsNone(review['sideHypothesis'])
        self.assertEqual(review['sideReason'],'both-sides-in-source-paint')

    def test_unseen_crop_is_not_a_negative(self):
        self.channels[:,:3,3]=0
        self.assertEqual(self.decision()['reason'],'outside-parser-view')

    def test_coincident_ankles_cannot_drive_visible_side_islands(self):
        self.context['ankles']['right']['xy']=self.context['ankles']['left']['xy']
        self.context['anklePair']={'separationPixels':0,'distinguishable':False}
        self.channels[:,8:,:2]=[.01,.85]
        review=self.decision()
        self.assertEqual(review['decision'],'shoe')
        self.assertEqual(review['sideReason'],'ankles-unresolved-in-capture')
        self.assertIsNone(review['sideHypothesis'])

    def test_face_color_and_missing_ankle_abstain(self):
        self.assertEqual(self.decision('source-face')['reason'],'source-paint-matches-face')
        self.context['ankles']={}
        self.assertEqual(self.decision()['reason'],'insufficient-ankle-support')


if __name__=='__main__':
    unittest.main()
