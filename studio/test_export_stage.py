"""A trusted local host receives only the solved frame and returns a bitmap."""
import hashlib
import io
import json
import os
import shutil
import subprocess
import tempfile
import unittest
import zipfile
from pathlib import Path
from unittest.mock import patch

from PIL import Image
from export_media import export
from observe import HERE


HOST = """<!doctype html><script>
let last;
window.studioProof=async f=>{
  const {width,height,rest,pose,time,stepSeconds}=f;
  let isolated=false;
  try{void parent.studio;}catch{isolated=true;}
  if(!isolated||navigator.onLine||f.source||f.history||f.attributes['data-rig']!=='fixture'||
    Object.keys(f.attributes).some(k=>!k.startsWith('data-'))||rest.turn!==0||f.view[2]!==200)
      throw Error('unexpected stage input');
  if(stepSeconds!==(last==null?0:time-last))throw Error('unexpected step');
  last=time;
  const c=document.createElement('canvas');
  c.width=width;c.height=height;
  const ctx=c.getContext('2d');
  const value=Math.round(pose.turn)+80;
  ctx.fillStyle='rgb('+value+', '+f.region[0]+', '+width+')';
  ctx.fillRect(0,0,width/2,height);
  return c;
};
</script>"""


class HostExport(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        script = """import {modelingFixture} from './test_modeling_fixture.mjs';
        const m=modelingFixture();m.source.svg[1]['data-rig']='fixture';
        m.animation.tracks.turn=[[0,0,'linear'],[1.5,30,'linear'],[3,0]];
        console.log(JSON.stringify(m));"""
        cls.project = subprocess.check_output(['node','--input-type=module','-e',script],cwd=HERE,timeout=30)

    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = root = Path(tmp.name)
        self.src = root/'rig.json'
        self.src.write_bytes(self.project)
        self.host = root/'visual.html'
        self.host.write_text(HOST,encoding='utf-8')
        self.out = root/'out.png'

    def save(self,fmt='png',**kw):
        return export(self.src,self.out,dict(format=fmt,stage=self.host,width=64,view=[7,0,100,50],**kw))

    def test_manual_still_keeps_transparency_and_reports_exact_host_bytes(self):
        result = self.save(pose={'turn':9},supersample=2)
        self.assertEqual(result['stageSha256'],hashlib.sha256(self.host.read_bytes()).hexdigest())
        self.assertEqual(result['rasterizer'],'stage')
        with Image.open(self.out) as im:
            self.assertEqual(im.size,(64,32))
            self.assertEqual(im.getpixel((3,2)),(89,7,128,255))
            self.assertEqual(im.getpixel((48,3)),(0,0,0,0))
        self.assertEqual(self.src.read_bytes(),self.project)

    def test_sequence_resolves_actual_pose_and_elapsed_time(self):
        # A custom stage owns the margins even when its region has another aspect ratio.
        self.save('png-sequence',start=.25,end=1,fps=4,height=48)
        with zipfile.ZipFile(self.out) as z:
            frames = json.loads(z.read('frames.json'))['frames']
            self.assertEqual([f['time'] for f in frames],[.25,.5,.75])
            colors = [Image.open(io.BytesIO(z.read(f['name']))).getpixel((1,2)) for f in frames]
        self.assertEqual(colors,[(85,7,64,255),(90,7,64,255),(95,7,64,255)])

    @unittest.skipUnless(shutil.which('ffmpeg') and shutil.which('ffprobe'),'FFmpeg 与 ffprobe 未配置')
    def test_movie_advances_all_frames_without_reusing_static_control_svg(self):
        self.out = self.root/'motion.mp4'
        notes = self.root/'progress.json'
        result=self.save('mp4',start=0,end=1.5,fps=4,supersample=2,progress=notes,background='#172a48')
        self.assertEqual(result['background'],'#172A48')
        progress = json.loads(notes.read_text(encoding='utf8'))
        self.assertEqual([progress['phase'],progress['frame'],progress['frames']],['done',6,6])
        pixels = subprocess.check_output(['ffmpeg','-v','error','-i',self.out,'-an',
                                          '-f','rawvideo','-pix_fmt','rgb24','-'],timeout=30)
        self.assertEqual(len(pixels),6*64*32*3)
        matte = 3*(64*9+52)
        for i in range(matte,len(pixels),64*32*3):
            for value,target in zip(pixels[i:i+3],(23,42,72)):
                self.assertLessEqual(abs(value-target),5)
        reds = list(pixels[3*(64*8+8)::64*32*3])
        # Lossy video may round red by a few levels, but the ramp must be intact.
        self.assertTrue(all(b>a for a,b in zip(reds,reds[1:])),reds)
        self.assertGreater(reds[-1]-reds[0],19)

    def test_background_is_an_opaque_mp4_color(self):
        with self.assertRaisesRegex(ValueError,'仅用于 MP4'):self.save(background='192A45')
        for color in ['#abc','#ff0011ef','000000:r=50','red',' 123456',True]:
            with self.assertRaisesRegex(ValueError,'六位 RGB'):self.save('mp4',background=color)
        self.assertFalse(self.out.exists())

    def test_rejects_non_pixel_formats_and_competing_methods(self):
        for fmt in ('wav','svg','studio-atlas','spine-rig'):
            with self.assertRaisesRegex(ValueError,'--stage'):self.save(fmt)
        with self.assertRaisesRegex(ValueError,'--rasterizer'):self.save(rasterizer='canvas')
        with self.assertRaisesRegex(ValueError,'额外'):
            export(self.root/'movie.mp4',self.out,dict(format='spine-frames',stage=self.host))
        self.host.unlink()
        with self.assertRaisesRegex(ValueError,'--stage'):self.save()
        self.assertFalse(self.out.exists())

    def test_misconfigured_stage_cannot_publish_or_leave_a_frame(self):
        for code,message in (('()=>document.createElement("canvas")','canvas'),
                             ('()=>new Promise(()=>{})','未完成')):
            self.host.write_text('<script>window.studioProof='+code+'</script>',encoding='utf8')
            with patch('export_stage.FRAME_TIMEOUT_MS',1500),self.assertRaisesRegex(ValueError,'0.625 秒.*'+message):
                self.save(time=.625)
            self.assertEqual(set(os.listdir(self.root)),{'rig.json','visual.html'})
