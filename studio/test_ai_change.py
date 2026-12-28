"""Output-frame evidence for pass, spill, no visible effect and render failure."""
import unittest
from PIL import Image
from ai_change import inspect_changes, measure
from ai_proof import preview_times


def image(pixels):
    pic = Image.new('RGBA',(10,5))
    for i in range(pixels):
        pic.putpixel((i,2),(255,0,0,4))
    return pic


class Change(unittest.TestCase):
    def test_premultiplied_colour_and_alpha(self):
        def diff(a,b):
            return measure(
                [lambda _, p=p: Image.new('RGBA',(1,1),p) for p in (a,b)],0)['pixels']
        self.assertEqual(diff((255,0,0,0),(0,0,255,0)),0)
        self.assertEqual(diff((255,0,0,3),(0,0,0,3)),0)
        self.assertEqual(diff((255,0,0,4),(0,0,0,4)),1)
        self.assertEqual(diff((0,0,0,4),(0,0,0,0)),1)

    def check(self, values, **options):
        frames = [dict(time=t,issues=[]) for t in (0,.1,.25,.5,.75,1)]
        data = dict(passed=True, summary=[], frames=frames)
        plan = dict(frames=[0,4], fps=4, only=[1,3], maxOutside=0, **options)
        if None in values:
            failed = values.index(None)/4
            next(r for r in frames if r['time']==failed)['issues'].append(dict(code='evaluation-failed'))
        inspect_changes(data, plan, [lambda _:image(0),lambda t:image(values[int(t*4)])], [10,5])
        self.assertNotIn('change',frames[1])
        return data

    def test_spill_peak_failure_and_thresholds(self):
        clean = self.check([0,1,5,0,0],minPeak=5,maxPixels=5)
        self.assertTrue(clean['passed'])
        self.assertEqual(clean['change']['peak']['box'],[0,2,5,1])
        self.assertEqual(preview_times(clean,[None]),[0,.5,1])
        bad = self.check([1,4,6,4,3],maxPixels=4)
        self.assertFalse(bad['passed'])
        spill, excess = bad['summary']
        self.assertEqual((spill['code'],spill['sampleCount'],spill['peakTime']),('change-spill',2,1))
        self.assertEqual((excess['code'],excess['peakError']),('change-excess',2))
        self.assertNotIn(.1,preview_times(bad,[None]))
        missing = self.check([0,2,3,1,0],minPeak=5)
        self.assertEqual(missing['summary'][0]['code'],'change-missing')
        self.assertEqual(missing['frames'][3]['issues'][0]['error'],2)

    def test_failed_frame_is_never_treated_as_identical(self):
        data = self.check([0,0,None,0,0],minPeak=4)
        self.assertFalse(data['passed'])
        self.assertEqual(data['change']['checked'],4)
        self.assertEqual(data['frames'][3]['change'],dict(frame=2,inside=True,failed=True))
        self.assertFalse(data['summary'])


if __name__ == '__main__':
    unittest.main()
