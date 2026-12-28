"""Synthetic Studio art, one browser at a time. Verify the exact PNGs sent to FFmpeg."""
import base64
import hashlib
import io
import json
import shutil
import subprocess
import tempfile
import unittest
import wave
import zipfile
from contextlib import closing
from pathlib import Path
from unittest.mock import patch,Mock

from PIL import Image
from playwright.sync_api import sync_playwright
from display_raster import DisplayRaster
from export_media import export
from export_movie import movie,_command
from export_render import display_export_url,render_parts,write_wave
from import_svg import import_project
from observe import HERE,browser_for,download_blob_url,open_page,pack
from test_export_media import setup,run_export


def animated_project(path):
    script="import {writeMovieDemo} from './examples/ai-export-movie-demo.mjs';writeMovieDemo(process.argv[1])"
    subprocess.run(['node','--input-type=module','-e',script,path],cwd=HERE,check=True)
    return path


def rgba(data):
    with Image.open(io.BytesIO(data)) as image:return image.convert('RGBA').tobytes()


def stream_data(path):
    info=subprocess.check_output(['ffprobe','-v','error','-show_streams','-of','json',path])
    streams=json.loads(info)['streams']
    return {s['codec_type']:s for s in streams}


def decoded(path,audio=False):
    params=['-map','0:a','-f','s16le'] if audio else ['-map','0:v','-pix_fmt','rgba','-f','rawvideo']
    return subprocess.check_output(['ffmpeg','-v','error','-i',path,*params,'pipe:1'])


class StreamTest(unittest.TestCase):
    def setUp(self):
        work=tempfile.TemporaryDirectory()
        self.addCleanup(work.cleanup)
        self.work=Path(work.name)

    def camera_project(self):
        svg=self.work/'camera.svg'
        svg.write_text("""<svg xmlns="http://www.w3.org/2000/svg" viewBox="20 90 160 21" clip-path="url(#left)">
            <style>svg { opacity:.5 }</style>
            <defs><clipPath id="left"><rect width="100" height="200"/></clipPath></defs>
            <rect width="200" height="200" fill="red"/>
            <rect x="20" y="90" width="160" height="21" fill="lime"/></svg>""",encoding='utf8')
        project=svg.with_suffix('.json')
        project.write_text(json.dumps(import_project(svg)),encoding='utf8')
        return project

    def test_only_explicit_view_clips_whole_delivery_pixels(self):
        src=self.camera_project()
        args=['--width','420','--height','120','--time','0']
        full=self.work/'full.png'
        run_export(src,full,*args)
        with Image.open(full) as image:
            self.assertEqual(image.convert('RGBA').getpixel((90,10)),(255,0,0,128))
        for mode,samples in [('display',1),('canvas',2),('tiled',4)]:
            dest=self.work/(mode+'.png')
            run_export(src,dest,*args,'--view','20','90','160','21','--rasterizer',mode,'--supersample',str(samples))
            with Image.open(dest) as image:
                # Projected edges at 32.4375 and 87.5625 leave rows [33,87).
                # The outer SVG's clip is in CSS pixels, before its viewBox scales the drawing.
                self.assertEqual(image.getchannel('A').getbbox(),(0,33,100,87),mode)
                self.assertEqual(image.crop((0,33,100,87)).getcolors(),[(100*54,(0,255,0,128))],mode)

    @unittest.skipUnless(shutil.which('ffmpeg') and shutil.which('ffprobe'),'本机未配置 FFmpeg')
    def test_direct_movie_view_margins_use_selected_background(self):
        movie=self.work/'camera.mp4'
        run_export(self.camera_project(),movie,'--width','420','--height','120','--view','20','90','160','21',
                   '--frames','0','2','--fps','30','--background','#172A48')
        frames=Image.frombytes('RGBA',(420,240),decoded(movie))
        for offset in (0,120):
            for y,expected in [(10,(23,42,72)),(60,(11,149,36)),(110,(23,42,72))]:
                color=frames.getpixel((90,offset+y))[:3]
                self.assertLessEqual(max(abs(a-b) for a,b in zip(color,expected)),5,color)

    def check_frames(self,page,display,options):
        settings={'format':'png-sequence',**options}
        url=display_export_url(page,display,settings)
        path=self.work/(str(options.get('rasterizer'))+str(options.get('supersample'))+'.zip')
        download_blob_url(page,path,url)
        with zipfile.ZipFile(path) as archive,closing(render_parts(page,display,settings,stream=True)) as frames:
            info=next(frames)
            manifest=json.loads(archive.read('frames.json'))
            self.assertEqual(len(manifest['frames']),info['count'])
            for record,image in zip(manifest['frames'],frames,strict=True):
                expected=rgba(archive.read(record['name']))
                self.assertEqual(len(expected),4*info['width']*info['height'])
                self.assertTrue(expected==rgba(image),record['time'])

    def check_release(self,page,display):
        count=page.locator('iframe').count()
        settings=dict(format='png-sequence',width=96,height=72,fps=4)
        with closing(render_parts(page,None,settings,stream=True)) as parts:
            next(parts)
            self.assertEqual(page.locator('iframe').count(),count+1)
        self.assertEqual(page.locator('iframe').count(),count)
        for stream,samples in [(True,1),(True,2),(False,1)]:
            with patch.object(display,'png',side_effect=OSError('raster failed')), \
                    self.assertRaisesRegex(OSError,'raster failed'), \
                    closing(render_parts(page,display,dict(settings,supersample=samples),stream=stream)) as parts:
                if stream:next(parts)
                next(parts)
            self.assertEqual(page.locator('iframe').count(),count)
        report=Mock()
        report.update.side_effect=PermissionError('status busy')
        with self.assertRaisesRegex(PermissionError,'status busy'):
            display_export_url(page,display,settings,report)
        self.assertEqual(page.locator('iframe').count(),count)

    @unittest.skipUnless(shutil.which('ffmpeg') and shutil.which('ffprobe'),'本机未配置 FFmpeg')
    def test_integer_frame_range(self):
        project=animated_project(self.work/'voice.json')
        single=self.work/'f123.mp4'
        args=['--width','96','--height','72','--fps','60']
        cache=self.work/'cache'
        selected=['--frames','123','124']
        run_export(project,single,*args,*selected,'--frame-cache',str(cache))
        streams=stream_data(single)
        self.assertEqual(int(streams['video']['nb_frames']),1)
        self.assertAlmostEqual(float(streams['video']['duration']),1/60,places=5)
        self.assertTrue(any(decoded(single,True)))
        nearby=self.work/'around.mp4'
        result=run_export(project,nearby,*args,'--frames','122','126','--frame-cache',str(cache))
        self.assertEqual(json.loads(result.stdout)['frameCache']['hits'],1)
        self.assertEqual(int(stream_data(nearby)['video']['nb_frames']),4)
        image=self.work/'f123.zip'
        run_export(project,image,*args,*selected,'--format','png-sequence')
        with zipfile.ZipFile(image) as archive:
            frames=json.loads(archive.read('frames.json'))['frames']
            self.assertEqual(len(frames),1)
            self.assertEqual(frames[0]['time'],123/60)
            self.assertAlmostEqual(frames[0]['duration'],1/60)
        wrong=self.work/'bad.mp4'
        run_export(project,wrong,*args,*selected,'--end','4',success=False)
        self.assertFalse(wrong.exists())

    @unittest.skipUnless(shutil.which('ffmpeg') and shutil.which('ffprobe'),'本机未配置 FFmpeg')
    def test_fractional_cut(self):
        project=animated_project(self.work/'voice.json')
        clip=self.work/'range.mp4'
        args=['--fps','30000/1001','--frames','122','129']
        run_export(project,clip,*args,'--width','96','--height','72')
        streams=stream_data(clip)
        self.assertEqual(int(streams['video']['nb_frames']),7)
        ticks=[round(i*48000*1001/30000) for i in range(122,130)]
        for stream in streams.values():
            self.assertEqual(stream['time_base'],'1/48000')
            self.assertEqual(stream['duration_ts'],ticks[-1]-ticks[0])
        segment=self.work/'range.wav'
        whole=self.work/'whole.wav'
        run_export(project,segment,*args)
        run_export(project,whole)
        with wave.open(str(whole),'rb') as src,wave.open(str(segment),'rb') as part:
            src.setpos(ticks[0])
            self.assertEqual(part.getnframes(),ticks[-1]-ticks[0])
            pcm=part.readframes(part.getnframes())
            self.assertTrue(any(pcm))
            self.assertTrue(pcm==src.readframes(part.getnframes()))
        packets=subprocess.check_output(['ffprobe','-v','error','-select_streams','v:0',
            '-show_entries','packet=pts,duration','-of','json',clip])
        pairs=[(p['pts'],p['duration']) for p in json.loads(packets)['packets']]
        self.assertEqual(pairs,[(a-ticks[0],b-a) for a,b in zip(ticks,ticks[1:])])

    def test_sequence_cut(self):
        project=setup(self.work)
        args=['--frames','2','9','--fps','24','--width','96','--height','72']
        gif=self.work/'part.gif'
        run_export(project,gif,*args)
        with Image.open(gif) as image:
            self.assertEqual(image.n_frames,7)
            for i,duration in enumerate([50,40,40,40,40,40,50]):
                image.seek(i)
                self.assertEqual(image.info['duration'],duration)
        spine=self.work/'part.zip'
        run_export(project,spine,*args,'--format','spine-frames')
        with zipfile.ZipFile(spine) as archive:
            manifest=json.loads(archive.read('manifest.json'))
        self.assertEqual(manifest['start'],2/24)
        self.assertAlmostEqual(manifest['duration'],7/24)
        self.assertEqual([x['time'] for x in manifest['frames']],[n/24-2/24 for n in range(2,9)])

    def test_all_source_pixels(self):
        art=setup(self.work)
        m=json.loads(art.read_bytes())
        m['animation']['tracks']['bend']=[[0,0,'step'],[.5,.8,'linear'],[1,0]]
        art.write_text(json.dumps(m),encoding='utf8')
        html=self.work/'player.html'
        pack(art,html)
        with sync_playwright() as api,browser_for(api) as browser:
            page=open_page(browser,html,(600,600),capture=False)
            display=DisplayRaster(browser)
            for raster,n in [('display',1),('display',2),('display',4),('canvas',1),('tiled',2)]:
                options=dict(width=231,height=157,rasterizer=raster,supersample=n,fps=7.5)
                with self.subTest(options=options):
                    self.check_frames(page,display if raster=='display' else None,options)
            self.check_release(page,display)
            for samples in (1,2,4):
                settings=dict(format='png-sequence',end=.5,fps=10,width=200,height=150,supersample=samples)
                with patch.object(display,'png',wraps=display.png) as draw, \
                        closing(render_parts(page,display,settings,stream=True)) as parts:
                    self.assertEqual(next(parts)['count'],5)
                    values=list(parts)
                    self.assertEqual(len(values),5)
                    self.assertEqual(draw.call_count,1)
                    self.assertTrue(all(image is values[0] for image in values))
            display.close()

    def test_animated_bitmap_is_not_a_hold(self):
        art=setup(self.work)
        model=json.loads(art.read_bytes())
        anim=io.BytesIO()
        Image.new('RGBA',(3,3),'red').save(anim,format='PNG',save_all=True,
            append_images=[Image.new('RGBA',(3,3),'blue')],duration=100,loop=0)
        data=anim.getvalue()
        self.assertIn(b'acTL',data)
        model['resources']['mark.png'].update(data=base64.b64encode(data).decode(),sha256=hashlib.sha256(data).hexdigest())
        model['animation']['tracks']={}
        art.write_text(json.dumps(model),encoding='utf8')
        html=self.work/'player.html'
        pack(art,html)
        with sync_playwright() as api,browser_for(api) as browser:
            page=open_page(browser,html,(600,600),capture=False)
            display=DisplayRaster(browser)
            settings=dict(format='png-sequence',fps=3,width=120,height=90,supersample=2)
            with patch.object(display,'png',wraps=display.png) as draw, \
                    closing(render_parts(page,display,settings,stream=True)) as parts:
                self.assertEqual(next(parts)['count'],3)
                self.assertEqual(len(list(parts)),3)
                self.assertEqual(draw.call_count,3)
            display.close()

    @unittest.skipUnless(shutil.which('ffmpeg') and shutil.which('ffprobe'),'本机未配置 FFmpeg')
    def test_mp4_and_audio(self):
        self.check_movie(animated_project(self.work/'actor.json'),True)

    @unittest.skipUnless(shutil.which('ffmpeg') and shutil.which('ffprobe'),'本机未配置 FFmpeg')
    def test_silent_mp4(self):
        self.check_movie(setup(self.work),False)

    def check_movie(self,actor,audible):
        html=self.work/'player.html'
        pack(actor,html)
        start,end=.07,.913
        settings=dict(format='mp4',width=175,height=143,start=start,end=end,fps=11.97,supersample=2)
        with sync_playwright() as api,browser_for(api) as browser:
            page=open_page(browser,html,(600,600),capture=False)
            display=DisplayRaster(browser)
            def download(path,opts):
                raster=display if opts['format']!='wav' else None
                download_blob_url(page,path,display_export_url(page,raster,opts))
            archive=movie(self.work,download,settings)
            display.close()
        status=self.work/'status.json'
        out=self.work/'stream.mp4'
        with patch('export_movie._command',wraps=_command) as command, \
                patch('export_movie._archived_frames',side_effect=AssertionError('不应创建中间 ZIP')):
            summary=export(actor,out,{**settings,'progress':status})
        self.assertEqual(command.call_args.args[2] is not None,audible)
        details=json.loads(status.read_bytes())
        self.assertEqual((details['phase'],details['frame'],details['frames'],details['percent']),('done',11,11,100))
        self.assertEqual(summary['outputSha256'],hashlib.sha256(out.read_bytes()).hexdigest())
        self.assertNotIn('progress',summary)
        self.assertTrue(decoded(archive)==decoded(out))
        samples=decoded(out,True)
        self.assertTrue(samples and samples==decoded(archive,True))
        self.assertEqual(any(samples),audible)
        media=stream_data(out)
        self.assertEqual((media['video']['width'],media['video']['height']),(176,144))
        self.assertEqual(int(media['video']['nb_frames']),11)
        self.assertEqual(int(media['video']['duration_ts']),round((end-start)*48000))
        for item in media.values():
            self.assertLess(abs(float(item['duration'])-(end-start)),.0011)

    def test_wave_chunks_and_file_reader(self):
        actor=animated_project(self.work/'actor.json')
        html=self.work/'player.html'
        pack(actor,html)
        settings=dict(format='wav',start=.13,end=4.13+1/48000)
        with sync_playwright() as api,browser_for(api) as browser:
            page=open_page(browser,html,(600,600),capture=False)
            blob=self.work/'browser.wav'
            download_blob_url(page,blob,display_export_url(page,None,settings))
            for mode in ('native','reader'):
                if mode=='reader':page.evaluate('Uint8Array.prototype.toBase64=undefined')
                out=self.work/(mode+'.wav')
                report=Mock()
                info=write_wave(page,out,settings,report)
                self.assertEqual(info['frames'],192001)
                self.assertEqual(report.update.call_count,3)
                self.assertTrue(out.read_bytes()==blob.read_bytes())

    def test_status_cli(self):
        project=setup(self.work)
        before=project.read_bytes()
        output=self.work/'take.zip'
        progress=self.work/'progress.json'
        result=run_export(project,output,'--progress',str(progress),'--fps','5','--rasterizer','tiled')
        self.assertEqual(json.loads(result.stdout)['format'],'png-sequence')
        done=json.loads(progress.read_bytes())
        self.assertEqual((done['phase'],done['percent'],done['frame'],done['frames']),('done',100,5,5))
        refused=self.work/'refused.mp4'
        run_export(project,refused,'--progress',str(progress),success=False)
        run_export(project,refused,'--progress',str(project),success=False)
        self.assertEqual(before,project.read_bytes())
        self.assertEqual(json.loads(progress.read_bytes()),done)
        self.assertFalse(refused.exists())
