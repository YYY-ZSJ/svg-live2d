"""Native stroke constraints without source identifiers or hidden references."""
from types import SimpleNamespace
import unittest

import numpy as np
from native_strand_pairs import NativeFragment,brief,brush_cost,native_bridges,native_tangent,tangent


class NativeBrush(unittest.TestCase):
    def test_cli_receipt_keeps_alternatives_separate(self):
        row={'foreground':'sleeve','connections':[{'hypothesis':'inferred'},{'hypothesis':'alternative'}]}
        chosen=brief(row,'report.json')
        self.assertEqual((chosen['foreground'],chosen['inferred']),('sleeve',1))
        held=brief({'automatic':None,'reports':[row],'unmeasuredCompetitors':['cuff']},'report.json')
        self.assertEqual((held['foreground'],held['inferred'],held['unmeasured']),(None,0,1))
        self.assertEqual(held['candidates'],[['sleeve',2]])

    def test_bending_visible_tails(self):
        x=np.linspace(0,9,20)
        arc=np.column_stack([x,.02*x*x])
        error=lambda v:np.linalg.norm(v-[-1,0])
        good=native_tangent(arc,0)
        self.assertLess(error(good),error(tangent(arc,0))/10)
        np.testing.assert_allclose(good,native_tangent(arc[::-1],1))
        for short in [arc[:2],np.zeros((5,2))]:
            np.testing.assert_array_equal(native_tangent(short,0),tangent(short,0))

    def test_style_conflict_and_fallback(self):
        style={'color':'rgb(0,0,0)','width':.5,'opacity':'0.6'}
        a=SimpleNamespace(brush=style)
        for change in [dict(color='rgb(0,2,0)'),dict(width=2),dict(opacity='1')]:
            self.assertIsNone(brush_cost(a,0,SimpleNamespace(brush={**style,**change}),1))
        self.assertEqual(brush_cost(a,0,SimpleNamespace(brush=None),1),0)
        self.assertEqual(brush_cost(a,0,SimpleNamespace(brush={**style,'width':.500000001}),1),0)

    def test_conflicting_styles_stay_reviewable(self):
        def line(a,b,width):
            points=np.column_stack([np.linspace(a,b,20),np.full(20,12.)])
            return NativeFragment(points,(True,True),np.zeros((2,3)),dict(color='black',width=width,opacity='1'))
        mask=np.zeros((30,70),bool)
        mask[:,20:45]=True
        pair=[line(4,19,1),line(46,63,2)]
        plain=native_bridges(pair,mask,70,False)
        self.assertEqual(len(plain[0]),1)
        guided=native_bridges(pair,mask,70,True)
        self.assertFalse(guided[0])
        self.assertEqual(guided[1][0]['status'],'alternative')
        self.assertEqual(guided[1][0]['ends'],plain[0][0]['ends'])


if __name__=='__main__':unittest.main()
