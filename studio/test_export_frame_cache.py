"""Interrupt MP4 export with real solves, then check the recovered frames and audio."""
import hashlib
import io
import json
import shutil
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from PIL import Image

from export_frame_cache import FrameCache
from export_media import export
from observe import browser_for, open_page, pack, sync_playwright
from test_export_media import setup,run_export
from test_export_movie_stream import animated_project,decoded


class FrameCacheFiles(unittest.TestCase):
    def setUp(self):
        temp=tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root=Path(temp.name).resolve()

    def test_identity_integrity_and_interruption(self):
        key=hashlib.sha256(b'<svg/>').hexdigest()
        cache=FrameCache(self.root,'browser-1',{})
        buf=io.BytesIO()
        Image.new('RGBA',(20,21),'navy').save(buf,'PNG')
        data=buf.getvalue()
        cache.store(key,data)
        self.assertEqual(cache.lookup(key,(20,21)),data)
        check=FrameCache(self.root,'browser-1',{})
        self.assertIsNone(check.lookup(key,(21,20)))
        self.assertEqual(check.stats['invalid'],1)
        with self.assertRaisesRegex(ValueError,'PNG'):cache.store(key,data,(20,22))
        with self.assertRaisesRegex(ValueError,'PNG'):cache.store(key,data[:-12])
        self.assertIsNone(FrameCache(self.root,'browser-2',{}).lookup(key))
        for mode in [dict(supersample=2),dict(rasterizer='canvas'),dict(rasterizer='tiled')]:
            self.assertIsNone(FrameCache(self.root,'browser-1',mode).lookup(key))
        same=FrameCache(self.root,'browser-1',dict(start=.45,fps=50,background='334455'))
        self.assertEqual(same.lookup(key),data)
        with patch('export_frame_cache.os.replace',side_effect=OSError('占用')):
            with self.assertRaises(OSError):cache.store(key,data)
        self.assertEqual(cache.lookup(key),data)
        self.assertEqual(len([p for p in self.root.rglob('*') if p.is_file()]),1)
        other='a'*64
        cache.store(other,data)
        record=cache._file(key)
        record.write_bytes(cache._file(other).read_bytes())
        self.assertIsNone(cache.lookup(key))
        record.write_bytes(data[:31])
        self.assertIsNone(cache.lookup(key))
        self.assertEqual(cache.stats['invalid'],2)
        cache.store(key,data)
        self.assertEqual(cache.lookup(key),data)
        with self.assertRaises(ValueError):cache.lookup('../bad')

    def test_incompatible_requests_preserve_source_and_destinations(self):
        source=self.root/'source.json'
        source.write_bytes(b'original')
        output=self.root/'movie.mp4'
        status=self.root/'job.json'
        for opts in [dict(format='png'),dict(stage='movie.html'),dict(frameCache=source),
                     dict(frameCache=output),dict(progress=status,frameCache=status)]:
            with self.subTest(opts),self.assertRaisesRegex(ValueError,'frame-cache|缓存路径'):
                export(source,output,{'format':'mp4','frameCache':self.root/'cache',**opts})
        self.assertEqual(source.read_bytes(),b'original')
        self.assertEqual(list(self.root.iterdir()),[source])


class CachedGeometry(unittest.TestCase):
    def test_inactive_surface_keeps_original_clips_and_live_pool(self):
        with tempfile.TemporaryDirectory() as work,sync_playwright() as api,browser_for(api) as browser:
            folder=Path(work)
            project=setup(folder)
            art=json.loads(project.read_bytes())
            art['source']['svg'][2:]=[
                ['defs',{},['clipPath',{'id':'model-cage-1'},['path',{'d':'M5 6h8v8z'}]]],
                ['g',{'id':'cloth'},
                    ['path',{'id':'base','d':'M4 4H92V68H4Z'}],
                    ['path',{'id':'hem','d':'M39 26L57 46','stroke':'white'}]]]
            art['rig']['skins'][0]['render']='path'
            project.write_text(json.dumps(art),encoding='utf8')
            pagefile=folder/'live.html'
            pack(project,pagefile)
            page=open_page(browser,pagefile,(192,144),capture=False,offline=True)
            result=page.evaluate("""async ()=>{
              const {openExportFrame}=await import('studio/export-frame.mjs');
              const frame=await openExportFrame(studio.snapshot(),{width:192,height:144});
              try{
                const rest=frame.xml(0),moving=frame.xml(.5),back=frame.xml(0);
                return {identical:rest===back,source:back.includes('id="model-cage-1"'),
                  visible:moving.includes('data-model-triangle="hem"'),
                  idle:back.includes('data-model-triangle="hem"'),
                  pool:frame.svg.querySelectorAll('clipPath').length,
                  clips:new DOMParser().parseFromString(back,'image/svg+xml').querySelectorAll('clipPath').length,
                  repeat:frame.xml(.5)===moving};
              }finally{frame.close();}
            }""")
            self.assertEqual(result.pop('clips'),1)
            self.assertGreater(result.pop('pool'),1)
            self.assertEqual(result,dict(identical=True,source=True,visible=True,idle=False,repeat=True))


@unittest.skipUnless(shutil.which('ffmpeg'),'需要 FFmpeg')
class CachedMovie(unittest.TestCase):
    def setUp(self):
        temp=tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root=Path(temp.name)
        self.options=dict(format='mp4',frameCache=self.root/'画面 缓存',fps=11.97,
                          width=175,height=143,supersample=2,start=.07,end=.913)

    def test_interrupted_cached_corrupt_and_clean_audio_video(self):
        project=animated_project(self.root/'actor.json')
        source=project.read_bytes()
        movie=self.root/'恢复.mp4'
        progress=self.root/'第一次.json'
        write=FrameCache.store

        def stop(cache,key,image,size):
            write(cache,key,image,size)
            if cache.stats['written']==3:raise InterruptedError('中断模拟')

        with patch.object(FrameCache,'store',stop),self.assertRaisesRegex(InterruptedError,'中断模拟'):
            export(project,movie,{**self.options,'progress':progress})
        self.assertFalse(movie.exists())
        self.assertEqual(json.loads(progress.read_bytes())['phase'],'failed')
        cached=list(self.options['frameCache'].rglob('*.frame'))
        self.assertEqual(len(cached),3)
        cached[1].write_bytes(b'incomplete')
        data=export(project,movie,{**self.options,'progress':self.root/'第二次.json'})
        self.assertEqual(data['frameCache']['invalid'],1)
        self.assertGreaterEqual(data['frameCache']['hits'],2)
        self.assertEqual(project.read_bytes(),source)
        clean=self.root/'顺序.mp4'
        result=export(project,clean,{k:v for k,v in self.options.items() if k!='frameCache'})
        self.assertNotIn('frameCache',result)
        self.assertEqual(decoded(movie),decoded(clean))
        audio=decoded(movie,True)
        self.assertTrue(any(audio))
        self.assertEqual(audio,decoded(clean,True))
        changed=self.root/'改底.mp4'
        repeat=export(project,changed,{**self.options,'background':'#003366'})
        self.assertEqual(repeat['frameCache']['written'],0)
        self.assertGreater(repeat['frameCache']['hits'],2)
        self.assertEqual(decoded(changed,True),audio)

    def test_cli_partial_repaint(self):
        project=setup(self.root)
        cache=self.options['frameCache']
        args=['--width','192','--fps','8','--frame-cache',str(cache)]
        initial=run_export(project,self.root/'原.mp4',*args)
        self.assertGreater(json.loads(initial.stdout)['frameCache']['written'],1)
        data=json.loads(project.read_bytes())
        data['animation']['tracks']['bend'].insert(1,[.25,.8,'linear'])
        project.write_text(json.dumps(data),encoding='utf8')
        movie=self.root/'改.mp4'
        updated=json.loads(run_export(project,movie,*args).stdout)['frameCache']
        self.assertGreater(updated['hits'],0)
        self.assertGreater(updated['written'],0)
        clean=self.root/'改后复核.mp4'
        run_export(project,clean,*args[:-2])
        self.assertEqual(decoded(movie),decoded(clean))
        self.assertNotEqual(decoded(movie),decoded(self.root/'原.mp4'))


if __name__=='__main__':
    unittest.main()
