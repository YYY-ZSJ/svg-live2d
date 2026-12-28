"""A rendered review does not change the edit or survive a change of film."""
from test_scene_browser import SceneBrowserFixture,download


class RenderReviewTest(SceneBrowserFixture):
    def render(self, transparent=False):
        p=self.page
        p.click('#export')
        if not transparent:
            p.check('#keep')
        download(p, '#webm', self.folder/'preview.webm')
        p.locator('#delivery [data-close]').click()
        self.assertTrue(p.locator('#reviewMode').is_visible())

    def test_play_seek_and_invalidate(self):
        p=self.page
        p.set_default_timeout(30000)
        p.check('#mute')
        p.check('#loop')
        before=p.evaluate('sceneDesk.snapshot()')
        self.render()
        self.assertEqual(p.get_attribute('#reviewMode','aria-pressed'),'true')
        p.click('#play')
        p.wait_for_selector('video.reviewMovie:visible')
        p.evaluate("""()=>new Promise(ok=>{
            const v=document.querySelector('.reviewMovie');
            if(v.currentTime>.18||v.ended)return ok();
            v.ontimeupdate=()=>{if(v.currentTime>.18)ok()};
        })""")
        self.assertTrue(p.evaluate('sceneDesk.observe().review'))
        p.click('video.reviewMovie')
        self.assertTrue(p.is_visible('#stage'))
        step=p.evaluate('sceneDesk.observe()')
        self.assertGreater(step['frame'],0)
        self.assertIn('actors',step)
        self.assertEqual(before,p.evaluate('sceneDesk.snapshot()'))
        p.evaluate('sceneDesk.seek(27)')
        p.click('#oneShot')
        self.assertTrue(p.is_disabled('#reviewMode'))
        p.click('#all')
        p.click('#reviewMode')
        self.assertEqual(p.get_attribute('#reviewMode','aria-pressed'),'false')
        p.click('#reviewMode')
        p.click('#settings')
        p.fill('#fps','25')
        p.click('#applySettings')
        self.assertTrue(p.is_hidden('#reviewMode'))
        self.assertEqual(p.locator('video.reviewMovie').count(),0)
        self.assertEqual(p.evaluate('sceneDesk.info().fps'),25)

    def test_section_and_background_match(self):
        p=self.page
        p.set_default_timeout(30000)
        p.check('#mute')
        p.evaluate('sceneDesk.seek(24)')
        p.click('#oneShot')
        self.render(transparent=True)
        self.assertTrue(p.is_disabled('#reviewMode'))
        p.check('#transparent')
        self.assertTrue(p.is_enabled('#reviewMode'))
        p.click('#play')
        p.wait_for_selector('video.reviewMovie:visible')
        p.wait_for_selector('video.reviewMovie',state='hidden')
        self.assertEqual(p.evaluate('sceneDesk.observe().frame'),47)
        self.assertTrue(p.is_visible('#stage'))
        with self.assertRaisesRegex(Exception,'时长'):
            p.evaluate("""async()=>{
                const blob=await fetch(document.querySelector('.reviewMovie').src).then(r=>r.blob());
                await sceneDesk.setReview(blob);
            }""")
        self.assertTrue(p.is_enabled('#reviewMode'))
        p.evaluate('sceneDesk.setReview(null)')
        self.assertTrue(p.is_hidden('#reviewMode'))

    def test_bad_review_does_not_replace_scene(self):
        p=self.page
        before=p.evaluate('sceneDesk.snapshot()')
        for args in ["null,undefined","new Blob(['hello']),{end:55}","new Blob(['bad'])"]:
            call='sceneDesk.setReview('+args+')'
            if args.startswith('null'):
                p.evaluate(call)
            else:
                with self.assertRaisesRegex(Exception,'回看'):
                    p.evaluate(call)
        self.assertTrue(p.is_hidden('#reviewMode'))
        self.assertEqual(p.evaluate('sceneDesk.snapshot()'),before)
