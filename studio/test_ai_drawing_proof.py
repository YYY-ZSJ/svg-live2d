"""Check the visible result of short drawing commands after real SVG import."""
import json
from pathlib import Path
import subprocess
import tempfile
import unittest

from observe import HERE


class DrawingProof(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.folder = Path(temp.name)

    def artwork(self, data):
        source = self.folder/'ink.svg'
        source.write_text('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 120">'+data+'</svg>', encoding='utf8')
        return source.read_bytes()

    def cli(self, *args, code=0):
        command = [a if isinstance(a, str) else json.dumps(a) for a in args]
        p = subprocess.run(['node', str(HERE/'cli.mjs'), *command], cwd=self.folder, capture_output=True, timeout=90)
        self.assertEqual(p.returncode, code, (p.stderr+p.stdout)[:600].decode('utf8', errors='replace'))
        return json.loads(p.stderr if code else p.stdout)

    def test_hole_is_not_an_independent_drawing(self):
        source = self.artwork('<path id="ink" fill-rule="evenodd" fill="#31205b" '
                              'd="M20 20H100V100H20Z M40 40H80V80H40Z M120 20H200V100H120Z"/>')
        cmd = ['ai', 'ink.svg', 'do']
        gate = ['--audit', dict(frames=[0,0], fps=60, change=dict(maxPixels=0,pixels=[240,120])),
                '--out', 'parts.json', '--brief']
        def split(n):
            return dict(revision=0, separate=[dict(id='ink', newId='patch', contour=n)])
        failed = self.cli(*cmd, split(1), *gate, '--report', 'hole.json', code=2)
        self.assertEqual(failed['audit']['first'][0]['code'], 'change-excess')
        self.assertEqual(failed['audit']['change']['peak']['box'], [40,40,40,40])
        self.assertFalse((self.folder/'parts.json').exists())
        clean = self.cli(*cmd, split(2), *gate)
        self.assertEqual(clean['audit']['change']['peak']['pixels'], 0)
        self.assertEqual((self.folder/'ink.svg').read_bytes(), source)
        result = self.folder/'parts.json'
        saved = json.loads(result.read_bytes())['source']
        self.cli('undo', 'parts.json')
        restored = json.loads(result.read_bytes())['source']
        self.assertEqual(len(restored['svg']), 3)
        self.cli('redo', 'parts.json')
        self.assertEqual(json.loads(result.read_bytes())['source'], saved)

    def test_lash_stays_visible_through_wink(self):
        self.artwork('<g id="socket" transform="translate(60 60) rotate(15)">'
                     '<ellipse id="whiteL" rx="42" ry="29" fill="white" transform="translate(3 -2)"/>'
                     '<circle id="irisL" r="20" fill="green"/></g>'
                     '<path id="whiteR" d="M140 60 Q178 -6 216 60 Q178 120 140 60Z" fill="white"/>'
                     '<circle id="irisR" r="21" cx="178" cy="60" fill="green"/>')
        eyes = {s:dict(white='white'+s, iris='iris'+s, blink='blink'+s,
                       lash=dict(id='edge'+s, stroke='#31102d', width=5)) for s in 'LR'}
        task = dict(head=dict(eyes=eyes), keys=dict(params=dict(blinkL=[[0,0],[.5,1],[1,0]])))
        audit = dict(frames=[0,12], fps=12, watch=dict(ids=['edgeL','edgeR','irisL','irisR'], pixels=[480,240]))
        self.cli('ai','ink.svg','do',task,'--audit',audit,'--out','live.json','--report','watch.json')
        rows = json.loads((self.folder/'watch.json').read_bytes())['details']['frames']
        def pixels(row):
            return {r['id']:r['pixels'] for r in row['watch']}
        self.assertTrue(all(pixels(row)['edgeL']>600 for row in rows))
        self.assertGreater(pixels(rows[0])['irisL'], 3000)
        self.assertEqual(pixels(next(r for r in rows if r['time']==.5))['irisL'], 0)
        self.assertEqual(len({(pixels(r)['edgeR'],pixels(r)['irisR']) for r in rows}), 1)
        self.cli('pack','live.json','fresh.html','editor')
        self.assertTrue((self.folder/'fresh.html').is_file())


if __name__ == '__main__':
    unittest.main()
