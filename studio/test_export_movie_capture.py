"""Optional PNG transport must preserve all RGBA channels and ordinary screenshots."""
import base64
import errno
import json
import tempfile
import unittest
from contextlib import closing
from pathlib import Path
from unittest.mock import patch

from playwright.sync_api import Error as BrowserError,sync_playwright
from display_raster import DisplayRaster
from export_frame_cache import FrameCache
from export_render import render_parts,_stage_png
from playwright.sync_api import ElementHandle
from observe import browser_for,open_page,pack
from test_export_media import setup
from test_export_movie_stream import rgba

ART='<svg xmlns="http://www.w3.org/2000/svg" width="47" height="61"><ellipse cx="24" cy="31" rx="22.3" ry="27.4" fill="#abc" opacity=".693"/></svg>'


class MovieDelivery(unittest.TestCase):
    def test_file_transfer_uses_one_temporary_frame_and_recovers(self):
        opts=dict(format='png-sequence',width=181,height=133,fps=8,supersample=2)
        with tempfile.TemporaryDirectory() as work,sync_playwright() as api,browser_for(api) as browser:
            folder=Path(work)
            project=setup(folder)
            model=json.loads(project.read_bytes())
            model['animation']['tracks']['bend']=[[0,0,'step'],[.25,1,'step'],[.5,0,'step'],[.75,.5]]
            project.write_text(json.dumps(model),encoding='utf8')
            html=folder/'test.html'
            pack(project,html)
            page=open_page(browser,html,(360,270),capture=False,offline=True)
            display=DisplayRaster(browser,movie=True)
            def frames(cache=None):
                return render_parts(page,display,opts,stream=True,frame_cache=cache)
            baseline=list(frames())
            self.assertEqual(baseline[1],baseline[2])
            self.assertNotEqual(baseline[1],baseline[3])
            scratch=folder/'scratch';scratch.mkdir()
            def temporary(**kw):return tempfile.TemporaryDirectory(dir=scratch,**kw)
            with patch('export_render.FILE_FRAME_CHARS',0),patch('export_render.TemporaryDirectory',temporary):
                cache=FrameCache(folder/'cache',browser.version,opts)
                before=page.locator('iframe').count()
                with patch('export_render._stage_png',wraps=_stage_png) as stage,closing(frames(cache)) as parts:
                    self.assertEqual(next(parts),baseline[0])
                    self.assertEqual(next(parts),baseline[1])
                    self.assertEqual(list(scratch.iterdir()),[])
                    self.assertFalse(stage.call_args.args[0].evaluate('n=>n.isConnected'))
                    self.assertEqual(stage.call_count,1)
                self.assertEqual(page.locator('iframe').count(),before)
                self.assertEqual(list(frames(cache)),baseline)
                self.assertGreater(cache.stats['hits'],0)
                with patch('export_render._stage_png',side_effect=AssertionError('cache miss')):
                    self.assertEqual(list(frames(cache)),baseline)
                for failure in [patch.object(Path,'open',side_effect=OSError(errno.ENOSPC,'full')),
                                patch.object(ElementHandle,'set_input_files',side_effect=BrowserError('blocked'))]:
                    with failure as attempted:
                        self.assertEqual(list(frames()),baseline)
                        self.assertEqual(attempted.call_count,1)
                    self.assertEqual(list(scratch.iterdir()),[])
                with patch.object(ElementHandle,'set_input_files',side_effect=InterruptedError('stop')):
                    with self.assertRaisesRegex(InterruptedError,'stop'):list(frames())
                self.assertEqual(list(scratch.iterdir()),[])
                with patch.object(display,'png',side_effect=OSError('raster failed')):
                    with self.assertRaisesRegex(OSError,'raster failed'):list(frames())
                self.assertEqual(page.locator('iframe').count(),before)
            display.close()

    def test_transparent_capture_and_one_way_fallback(self):
        with sync_playwright() as api,browser_for(api) as browser:
            plain=DisplayRaster(browser)
            self.assertIsNone(plain._capture)
            ref=rgba(plain.png(ART))
            self.assertEqual(ref[3],0)
            self.assertTrue(0<max(ref[3::4])<255)
            plain.close()
            fast=DisplayRaster(browser,movie=True)
            self.assertEqual(rgba(fast.png(ART)),ref)
            self.assertEqual(rgba(base64.b64decode(fast.png(ART,encoded=True))),ref)
            if fast._capture:
                with patch.object(fast._capture,'send',side_effect=BrowserError('unsupported command')) as send:
                    self.assertEqual(rgba(fast.png(ART)),ref)
                    self.assertIsNone(fast._capture)
                    self.assertEqual(rgba(base64.b64decode(fast.png(ART,encoded=True))),ref)
                    self.assertEqual(send.call_count,1)
            fast.close()

    def test_close_after_draw_and_older_decoders(self):
        settings=dict(format='png-sequence',width=137,height=103,start=.07,end=.44,fps=8,supersample=4)
        with tempfile.TemporaryDirectory() as folder,sync_playwright() as api,browser_for(api) as browser:
            html=Path(folder)/'player.html'
            pack(setup(Path(folder)),html)
            page=open_page(browser,html,(600,600),capture=False)
            stage=DisplayRaster(browser,movie=True)
            page.evaluate("""()=>{
              const close=ImageBitmap.prototype.close;
              globalThis.closedBitmaps=0;
              ImageBitmap.prototype.close=function(){
                closedBitmaps++;
                return close.call(this);
              };
            }""")
            reference=None
            for mode in ('active','missing','blocked'):
                if mode=='missing':page.evaluate('globalThis.createImageBitmap=undefined')
                if mode=='blocked':page.evaluate("()=>{globalThis.createImageBitmap=async()=>{throw Error('disabled')}}")
                with closing(render_parts(page,stage,settings,stream=True)) as parts:
                    self.assertEqual(next(parts)['count'],3)
                    frames=[rgba(png) for png in parts]
                self.assertEqual(page.evaluate('closedBitmaps'),3)
                self.assertEqual(len(set(frames)),3)
                if reference is None:reference=frames
                else:self.assertTrue(reference==frames)
            stage.close()
