"""Check optional visual models, network-free input materialization and the MP4 dependency boundary."""
import base64
from contextlib import contextmanager
import hashlib
from http.server import BaseHTTPRequestHandler,ThreadingHTTPServer
import io
import json
import os
from pathlib import Path
import shutil
import subprocess
import tempfile
from threading import Thread
import unittest
from unittest.mock import patch

from PIL import Image
from export_media import export
from export_movie import movie
from import_svg import import_project
from observe import HERE
from vision.weights import CACHE
from vision_capture import grab


@contextmanager
def network_counter():
    requests=[]
    class Handler(BaseHTTPRequestHandler):
        def unavailable(self):
            requests.append(self.path);self.send_error(503)
        do_GET=do_CONNECT=unavailable
        def log_message(self,*args):pass
    with ThreadingHTTPServer(('127.0.0.1',0),Handler) as server:
        task=Thread(target=server.serve_forever,daemon=True);task.start()
        try:yield f'http://127.0.0.1:{server.server_port}',requests
        finally:server.shutdown();task.join()


def analyze(project,report,proxy,cache):
    env={**os.environ,'PUPPET_MODEL_DIR':str(cache),'HTTPS_PROXY':proxy,'HTTP_PROXY':proxy,'NO_PROXY':''}
    return subprocess.run(['node',str(HERE/'cli.mjs'),'analyze',str(project),str(report),'--offline','--general','--max-side','96'],
                          env=env,capture_output=True,text=True,encoding='utf8',timeout=75)


class OptionalDependencies(unittest.TestCase):
    def test_missing_and_corrupt_local_weights_leave_sources_and_network_alone(self):
        with tempfile.TemporaryDirectory() as tmp,network_counter() as (proxy,requests):
            work=Path(tmp);report=work/'result.json';cache=work/'weights'
            source=HERE/'examples/crystal.svgrig.json';base=source.read_bytes()
            for message in ['缺少离线权重','SHA-256']:
                if message=='SHA-256':
                    cache.mkdir();(cache/'parsing.onnx').write_bytes(b'damaged')
                result=analyze(source,report,proxy,cache)
                self.assertNotEqual(result.returncode,0)
                self.assertIn(message,result.stderr);self.assertFalse(report.exists())
                if message=='缺少离线权重':self.assertFalse(cache.exists())
                else:self.assertEqual((cache/'parsing.onnx').read_bytes(),b'damaged')
            self.assertEqual(source.read_bytes(),base);self.assertEqual(requests,[])

    @unittest.skipUnless(all((CACHE/f).is_file() for f in ['parsing.onnx','pose.onnx']),'需要两份已校验的公开 ONNX 权重')
    def test_cached_general_models_run_offline(self):
        with tempfile.TemporaryDirectory() as tmp,network_counter() as (proxy,requests):
            output=Path(tmp)/'candidates.json';result=analyze(HERE/'examples/crystal.svgrig.json',output,proxy,CACHE)
            self.assertEqual(result.returncode,0,result.stderr)
            report=json.loads(output.read_text(encoding='utf8'))
            self.assertGreater(len(report['parts']),0);self.assertEqual(len(report['sourceFingerprint']),64)
            self.assertEqual(requests,[])

    def test_embedded_bytes_resolve_without_original_http_server(self):
        with tempfile.TemporaryDirectory() as tmp,network_counter() as (server,calls):
            path=Path(tmp);uri=server+'/paint.png';source=path/'isolated.svg';file=path/'isolated.json'
            source.write_text(f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><image id="paint" width="24" height="24" href="{uri}"/></svg>',encoding='utf8')
            model=import_project(source);file.write_text(json.dumps(model),encoding='utf8')
            with self.assertRaisesRegex(ValueError,'导入工程资源表'):grab(file,model['view'],64,offline=True)
            out=io.BytesIO();Image.new('RGB',(3,3),(63,130,84)).save(out,'PNG');pixels=out.getvalue()
            model['resources']={uri:{'data':base64.b64encode(pixels).decode(),'mime':'image/png','sha256':hashlib.sha256(pixels).hexdigest()}}
            file.write_text(json.dumps(model),encoding='utf8')
            rgb,codes,table=grab(file,model['view'],64,offline=True)
            self.assertEqual(list(rgb[32,32]),[63,130,84])
            self.assertEqual(table[int(codes[32,32])],'paint');self.assertEqual(calls,[])

    def test_missing_ffmpeg_precedes_frame_render_and_all_writes(self):
        with tempfile.TemporaryDirectory() as tmp,patch.dict(os.environ,{'PATH':tmp}):
            with self.assertRaisesRegex(FileNotFoundError,'FFmpeg'):
                movie(Path(tmp),lambda *a:self.fail('不应先绘制每一帧'),{'format':'mp4'})
            self.assertEqual(list(Path(tmp).iterdir()),[])

    @unittest.skipUnless(shutil.which('ffmpeg') and shutil.which('ffprobe'),'需要已安装的 FFmpeg 和 FFprobe')
    def test_local_encoder_produces_three_picture_packets_and_audio(self):
        with tempfile.TemporaryDirectory() as tmp:
            work=Path(tmp);source=work/'art.svg';file=work/'art.json';video=work/'three.mp4'
            source.write_text('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><rect id="ink" width="24" height="24" fill="#336a55"/></svg>',encoding='utf8')
            file.write_text(json.dumps(import_project(source)),encoding='utf8')
            export(file,video,{'format':'mp4','width':32,'height':32,'fps':8,'start':0,'end':.375})
            raw=subprocess.check_output(['ffprobe','-v','error','-show_streams','-of','json',str(video)])
            streams={s['codec_type']:s for s in json.loads(raw)['streams']}
            self.assertEqual((streams['video']['codec_name'],streams['video']['nb_frames']),('h264','3'))
            self.assertEqual(streams['audio']['codec_name'],'aac')


if __name__=='__main__':unittest.main()
