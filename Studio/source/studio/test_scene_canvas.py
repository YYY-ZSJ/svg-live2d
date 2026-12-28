"""Trusted canvas renderer at the same shot clock and sample size as an SVG actor."""
from test_scene_browser import SceneBrowserFixture

INSTALL = """() => {
    window.jobs=[];
    window.closedLayers=0;
    window.factory=({actor,exporting})=>{
        const canvas=document.createElement('canvas');
        return {
            async draw({pose,width,height,fps,local,time}){
                jobs.push({actor:actor.model,exporting,stride:pose.stride,width,height,fps,local,time});
                await new Promise(resolve=>setTimeout(resolve,12));
                if(window.failAt===local)throw Error('不能绘制 '+local);
                canvas.width=width;
                canvas.height=height;
                const c=canvas.getContext('2d');
                c.fillStyle='rgb('+local+',128,196)';c.fillRect(0,0,width,height);
                return canvas;
            },
            close(){closedLayers++}
        };
    };
    sceneDesk.setActorRenderer(factory);
    return sceneDesk.ready();
}"""

PIXEL = """async ([frame,samples])=>{
    const image=await createImageBitmap(await sceneDesk.png(frame,true,false,samples));
    const canvas=document.createElement('canvas');canvas.width=image.width;canvas.height=image.height;
    const c=canvas.getContext('2d');
    c.drawImage(image,0,0);image.close();
    return [...c.getImageData(240,135,1,1).data];
}"""


class SceneCanvasTest(SceneBrowserFixture):
    def test_dissolve_copies_each_synchronous_canvas_before_reuse(self):
        p = self.page
        p.locator('#shots button').nth(1).click()
        p.click('#join summary')
        p.select_option('#transition', 'dissolve')
        p.fill('#overlap', '9')
        p.click('#joinApply')
        colors = p.evaluate("""async ()=>{
            const shared = document.createElement('canvas');
            sceneDesk.setActorRenderer(()=>({
                draw({width,height,local}){
                    shared.width=width;shared.height=height;
                    const ctx=shared.getContext('2d');
                    ctx.fillStyle='rgb('+local+',128,196)';
                    ctx.fillRect(0,0,width,height);
                    return shared;
                }
            }));
            sceneDesk.seek(19);
            await sceneDesk.ready();
            const canvases=Array.from(document.querySelectorAll('#stage div'),
                host=>host.shadowRoot?.querySelector('canvas')).filter(Boolean);
            return canvases.map(c=>c.getContext('2d').getImageData(0,0,1,1).data[0]);
        }""")
        self.assertEqual(colors, [19, 4])

    def test_seek_motion_and_release(self):
        page = self.page
        before = page.evaluate('()=>{sceneDesk.seek(8);return sceneDesk.observe().actors[0]}')
        page.evaluate(INSTALL)
        first = page.evaluate('jobs[0]')
        self.assertEqual(first['stride'], before['pose']['stride'])
        self.assertEqual(first['time'], before['time'])
        self.assertEqual(first['fps'], 24)
        self.assertFalse(first['exporting'])
        calls = page.evaluate("""async ()=>{
            for(const frame of [4,5,10,17])sceneDesk.seek(frame);
            await sceneDesk.ready();
            return jobs.map(j=>j.local);
        }""")
        self.assertEqual(calls,[8,17])
        page.evaluate('()=>{sceneDesk.seek(24);return sceneDesk.ready()}')
        self.assertEqual(page.evaluate('closedLayers'), 1)
        page.evaluate('sceneDesk.setActorRenderer(null)')
        self.assertEqual(page.evaluate('closedLayers'), 2)
        self.assertEqual(page.evaluate('()=>{sceneDesk.seek(8);return sceneDesk.observe().actors[0]}'),before)

    def test_export_waits_errors_and_recovers(self):
        page = self.page
        page.evaluate(INSTALL)
        self.assertEqual(page.evaluate(PIXEL,[9,1]), [9,128,196,255])
        self.assertEqual(page.evaluate(PIXEL,[11,2]), [11,128,196,255])
        first, second = page.evaluate('jobs.filter(j=>j.exporting)')
        for axis in ('width','height'):
            self.assertLessEqual(abs(second[axis]-first[axis]*2),1)
        page.evaluate('window.failAt=12')
        with self.assertRaisesRegex(Exception,'不能绘制 12'):
            page.evaluate(PIXEL,[12,2])
        self.assertEqual(page.evaluate(PIXEL,[13,2]), [13,128,196,255])
        with self.assertRaisesRegex(Exception,'不能绘制 12'):
            page.evaluate('()=>{sceneDesk.seek(12);return sceneDesk.ready()}')
        page.evaluate('()=>{sceneDesk.seek(0);return sceneDesk.ready()}')
        page.evaluate('sceneDesk.setActorRenderer(null)')
        self.assertEqual(page.evaluate('closedLayers'),3)

    def test_superseded_preview_and_bad_dimensions(self):
        page = self.page
        settled = page.evaluate("""async ()=>{
            let unlock,started;
            const gate=new Promise(resolve=>unlock=resolve);
            const signal=new Promise(resolve=>started=resolve);
            const frames=[];
            sceneDesk.setActorRenderer(()=>({
                async draw({local,width,height}){
                    frames.push(local);
                    if(!local){started();await gate;}
                    const canvas=document.createElement('canvas');
                    canvas.width=width;canvas.height=height;
                    return canvas;
                }
            }));
            await signal;
            sceneDesk.seek(3);sceneDesk.seek(6);sceneDesk.seek(9);
            unlock();
            await sceneDesk.ready();
            return frames;
        }""")
        self.assertEqual(settled,[0,9])
        page.evaluate("sceneDesk.setActorRenderer(()=>({draw:()=>document.createElement('canvas')}))")
        with self.assertRaisesRegex(Exception, '角色画布尺寸'):
            page.evaluate('sceneDesk.ready()')
        with self.assertRaisesRegex(Exception, '角色画布尺寸'):
            page.evaluate(PIXEL,[0,1])

    def test_no_renderer_in_film_and_failed_install_keeps_svg(self):
        page = self.page
        before = page.evaluate('sceneDesk.snapshot()')
        with self.assertRaisesRegex(Exception,'draw'):
            page.evaluate('sceneDesk.setActorRenderer(()=>({}))')
        self.assertEqual(page.evaluate('sceneDesk.snapshot()'),before)
        self.assertTrue(page.evaluate('sceneDesk.observe().actors[0].bones.hip'))
        page.evaluate(INSTALL)
        self.assertEqual(page.evaluate('sceneDesk.snapshot()'),before)
        page.evaluate('sceneDesk.setActorRenderer(()=>null)')
        self.assertTrue(page.evaluate('sceneDesk.observe().actors[0].bones.hip'))
