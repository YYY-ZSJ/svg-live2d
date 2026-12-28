"""用独立的高分辨率 PNG 按预乘色积分，核对离线、命令行和分场导出。"""
from io import BytesIO
import json
from pathlib import Path
import tempfile
import unittest
import wave
import zipfile

import numpy as np
from PIL import Image
from observe import browser_for, open_page, pack, sync_playwright
from test_export_display import export_bytes
from test_export_media import setup, pixels, run_export
from test_scene_browser import SceneBrowserFixture, download


def premultiplied(data):
    a=pixels(data).astype(float)
    a[:,:,:3]*=a[:,:,3:]/255
    return a


def check_area(result,source,s):
    img=premultiplied(result)
    h,w=img.shape[:2]
    ref=premultiplied(source).reshape(h,s,w,s,4).mean(axis=(1,3))
    diff=abs(img-ref)
    assert (img[:,:,3]==0).any() and ((img[:,:,3]>0)&(img[:,:,3]<255)).any()
    assert diff[:,:,3].max()<=.51 and diff.max()<=1.51,(diff.max(),diff[:,:,3].max())
    print(w,h,s,'alpha',float(diff[:,:,3].max()),'premultiplied',float(diff.max()))


class SampleExport(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.tmp=tempfile.TemporaryDirectory()
        cls.folder=Path(cls.tmp.name)
        cls.file=setup(cls.folder)
        cls.entry=cls.folder/'editor.html'
        pack(cls.file,cls.entry,'editor')
        cls.api=sync_playwright().start()
        cls.browser=browser_for(cls.api)

    @classmethod
    def tearDownClass(cls):
        cls.browser.close()
        cls.api.stop()
        cls.tmp.cleanup()

    def setUp(self):
        self.page=open_page(self.browser,self.entry,(1240,860),False)
        self.addCleanup(self.page.close)
        self.page.context.set_offline(True)
        self.page.set_default_timeout(8500)

    def test_bands_and_formats(self):
        p=self.page
        original=p.evaluate('studio.snapshot()')
        for s,raster in [(2,'canvas'),(4,'tiled')]:
            opts=dict(format='png',time=.315,rasterizer=raster)
            ref=export_bytes(p,dict(opts,width=451*s,height=311*s))
            png=export_bytes(p,dict(opts,width=451,height=311,supersample=s))
            check_area(png,ref,s)
        opts=dict(width=134,height=98,supersample=2,fps=4)
        with zipfile.ZipFile(BytesIO(export_bytes(p,dict(opts,format='png-sequence')))) as z:
            meta=json.loads(z.read('frames.json'))
            self.assertEqual([meta[k] for k in ('width','height','supersample')],[134,98,2])
            self.assertEqual([f['time'] for f in meta['frames']],[0,.25,.5,.75])
            ref=export_bytes(p,dict(format='png',time=.5,width=268,height=196))
            check_area(z.read(meta['frames'][2]['name']),ref,2)
        with zipfile.ZipFile(BytesIO(export_bytes(p,dict(opts,format='spine-frames')))) as z:
            self.assertEqual(pixels(z.read('images/frame-000002.png')).shape,(98,134,4))
        with Image.open(BytesIO(export_bytes(p,dict(opts,format='gif')))) as gif:
            self.assertEqual((gif.size,gif.n_frames),((134,98),4))
        self.assertEqual(p.evaluate('studio.snapshot()'),original)

    def test_display(self):
        ref=self.folder/'display.png'
        out=self.folder/'aa.png'
        run_export(self.file,ref,'--width','414','--height','312','--time','.5')
        run_export(self.file,out,'--width','207','--height','156','--time','.5','--supersample','2')
        check_area(out.read_bytes(),ref.read_bytes(),2)

    def test_pair_reduction_matches_replicated_samples(self):
        # Replicating every source pixel into a 2x2 square gives exactly the
        # same weighted average in the independent, general 4x reducer.
        result=self.page.evaluate("""async()=>{
          const {areaReducer}=await import('studio/export-raster.mjs');
          const w=517,h=513;
          function surface(n){
            const canvas=document.createElement('canvas');
            canvas.width=w*n;canvas.height=h*n;
            return canvas.getContext('2d',{willReadFrequently:true});
          }
          const source=surface(2),expanded=surface(4);
          const data=source.createImageData(w*2,h*2);
          for(let i=0;i<w*h*4;i++){
            const k=i*4;
            data.data[k]=i%256;
            data.data[k+1]=(i*3)%256;
            data.data[k+2]=(i*7)%256;
            data.data[k+3]=i<4*w?255:i<8*w?0:(i*17)%256;
          }
          source.putImageData(data,0,0);
          expanded.imageSmoothingEnabled=false;
          expanded.drawImage(source.canvas,0,0,w*4,h*4);
          const pixels=(n,ctx)=>areaReducer(w,h,n)(ctx.canvas).getContext('2d').getImageData(0,0,w,h).data;
          const a=pixels(2,source),b=pixels(4,expanded);
          return a.findIndex((value,i)=>value!==b[i]);
        }""")
        self.assertEqual(result,-1)

    def test_editor_and_bounds(self):
        p=self.page
        p.click('#openExport')
        p.select_option('[data-ex=format]','png')
        p.select_option('[data-ex=samples]','4')
        p.fill('[data-ex=w]','160')
        p.fill('[data-ex=h]','120')
        saved=self.folder/'saved.png'
        download(p,'[data-ex=save]',saved)
        check_area(saved.read_bytes(),export_bytes(p,dict(format='png',width=640,height=480)),4)
        for fmt in ['spine-rig','svg','wav','studio-atlas']:
            p.select_option('[data-ex=format]',fmt)
            self.assertFalse(p.locator('[data-ex=samples]').is_visible())
        for opts in [dict(supersample=3),dict(width=8192,supersample=4),
                     dict(width=4096,height=2160,supersample=4),dict(format='svg',supersample=2)]:
            message=p.evaluate("async o=>{try{await studio.exportMedia(o)}catch(e){return e.message}}",opts)
            self.assertIn('超采样',message)


class SceneSamples(SceneBrowserFixture):
    def test_stills_and_zip(self):
        p=self.page
        p.click('#export')
        p.select_option('#samples','2')
        self.assertIn('--supersample 2',p.inner_text('#command'))
        still=self.folder/'still.png'
        download(p,'#still',still)
        self.assertEqual(pixels(still.read_bytes()).shape,(270,480,4))
        p.select_option('#preset','mp4')
        archive=self.folder/'scene.zip'
        download(p,'#zip',archive)
        with zipfile.ZipFile(archive) as z:
            meta=json.loads(z.read('frames.json'))
            self.assertEqual(meta['supersample'],2)
            self.assertEqual(len(meta['frames']),48)
            self.assertEqual(pixels(z.read(meta['frames'][25]['name'])).shape,(270,480,4))
            with wave.open(BytesIO(z.read('mix.wav'))) as track:
                self.assertEqual((track.getnchannels(),track.getframerate(),track.getnframes()),(2,48000,96000))

    def cancel_export(self, kind, failure=None):
        p=self.page
        # After one real frame, hold the next decoded image until Playwright has
        # delivered the user's input. No race against encoding or the layout check.
        gate=p.evaluate_handle("""failure=>{
            const decode=Image.prototype.decode,progress=document.getElementById('progress');
            const gate={waiting:false},resume=new Promise(resolve=>{
                gate.release=()=>{Image.prototype.decode=decode;resolve();};
            });
            Image.prototype.decode=async function(){
                await decode.call(this);
                if(progress.hidden||progress.value===0)return;
                gate.waiting=true;await resume;
                if(failure)throw Error(failure);
            };
            return gate;
        }""",failure)
        try:
            p.click('#'+kind)
            p.wait_for_function("g=>g.waiting||document.getElementById('cancelRender').hidden",arg=gate)
            self.assertTrue(gate.evaluate("g=>g.waiting"),p.inner_text('#exportStatus'))
            self.assertEqual(p.locator('#progress').get_attribute('value'),'1')
            if kind=='webm':
                p.click('#cancelRender')
            else:
                p.keyboard.press('Escape')
        finally:
            gate.evaluate("g=>g.release()")
            gate.dispose()
        p.wait_for_function("()=>document.getElementById('cancelRender').hidden")

    def test_cancel_and_retry(self):
        p=self.page
        before=p.evaluate('[sceneDesk.snapshot(),sceneDesk.observe()]')
        downloads=[]
        p.on('download',lambda d:downloads.append(d.suggested_filename))
        p.click('#export')
        p.select_option('#samples','4')
        # Repeated native Escape requests may become non-cancelable in Chromium.
        for kind in ('webm','zip','zip','zip'):
            self.cancel_export(kind)
            self.assertIn('已取消',p.inner_text('#exportStatus'))
            self.assertTrue(p.locator('#delivery').is_visible())
            self.assertTrue(p.locator('#webm').is_enabled())
            self.assertTrue(p.locator('#zip').is_enabled())
            self.assertFalse(p.locator('body > div[inert]').count())
            self.assertEqual(before,p.evaluate('[sceneDesk.snapshot(),sceneDesk.observe()]'))
            self.assertFalse(downloads)
        self.cancel_export('zip','第二帧解码失败')
        self.assertIn('第二帧解码失败',p.inner_text('#exportStatus'))
        self.assertFalse(downloads)
        p.select_option('#samples','2')
        download(p,'#webm',self.folder/'retry.webm')
        self.assertEqual(downloads,['film.webm'])
        self.assertEqual((self.folder/'retry.webm').read_bytes()[:4],b'\x1aE\xdf\xa3')
        self.assertEqual(before,p.evaluate('[sceneDesk.snapshot(),sceneDesk.observe()]'))
