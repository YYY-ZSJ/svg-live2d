"""A resized review viewport must be in effect on the first sampled pose."""
from pathlib import Path
import subprocess
import tempfile
import unittest

from ai_proof import capture,difference
from observe import HERE,browser_for,open_page,pack,sync_playwright


class AIProof(unittest.TestCase):
    def test_first_mesh_capture_matches_repeat(self):
        js="import {seamFixture} from './test_modeling_seam_fixture.mjs';console.log(JSON.stringify(seamFixture()))"
        with tempfile.TemporaryDirectory() as tmp,sync_playwright() as api,browser_for(api) as browser:
            src=Path(tmp)/'waist.json'
            src.write_bytes(subprocess.check_output(['node','--input-type=module','-e',js],cwd=HERE,timeout=20))
            entry=Path(tmp)/'waist.html'
            pack(src,entry)
            page=open_page(browser,entry,(420,239))
            region=[25,28,100,57]
            first=capture(page,region,.8)
            again=capture(page,region,.8)
            self.assertEqual(difference(first,again),0)
            self.assertGreater(difference(first,capture(page,region,2.1)),1000)
            self.assertEqual(difference(first,capture(page,region,.8)),0)


if __name__=='__main__':
    unittest.main()
