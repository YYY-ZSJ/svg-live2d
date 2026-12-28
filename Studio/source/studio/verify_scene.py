"""Compare decoded scene videos with the native PNG and WAV outputs, including frame boundaries."""
import argparse
import base64
import hashlib
import io
import json
from pathlib import Path
import subprocess
import tempfile

import numpy as np
from PIL import Image

from observe import HERE, browser_for, sync_playwright
from scene_render import FRAME


def source_audio(page, first, end):
    encoded = page.evaluate("""async ([a,b])=>{
        const data=sceneDesk.wav(a,b),r=new FileReader();
        return new Promise((ok,no)=>{
          r.onload=()=>ok(r.result.split(',')[1]);r.onerror=no;r.readAsDataURL(data);
        });
    }""", [first, end])
    return np.frombuffer(base64.b64decode(encoded), '<i2', offset=44).astype(np.float64).reshape(-1,2)/32768


def audio_check(page, file, first, end):
    ref = source_audio(page, first, end)
    raw = subprocess.check_output(['ffmpeg','-v','error','-i',file,'-map','0:a:0','-f','f32le','-ac','2','-ar','48000','-'])
    actual = np.frombuffer(raw,'<f4').astype(np.float64).reshape(-1,2)
    if file.suffix == '.mp4':
        assert 0 <= len(actual)-len(ref) < 1024, (len(actual),len(ref))
        actual = actual[:len(ref)]
    assert ref.shape == actual.shape, (ref.shape,actual.shape)
    if not np.any(ref):
        peak=float(np.max(np.abs(actual)))
        assert peak<.0001,peak
        return dict(samples=len(ref),silentPeak=peak)
    def similarity(a,b):
        return float(np.sum(a*b)/np.sqrt(np.sum(a*a)*np.sum(b*b)))
    lag = max(range(-64,65),key=lambda k:similarity(ref[64:-64],actual[64+k:len(actual)-64+k]))
    corr = similarity(ref,actual)
    assert abs(lag)<=1 and corr>.98, (lag,corr)
    return dict(samples=len(ref),correlation=corr,lagSamples=lag)


def image_check(page, file, first, points, width, height, samples=1):
    transparent = file.suffix != '.mp4'
    selector='+'.join(f'eq(n\\,{i-first})' for i in points)
    decoder=['-c:v','libvpx-vp9'] if file.suffix=='.webm' else []
    frames=subprocess.check_output(['ffmpeg','-v','error',*decoder,'-i',file,'-vf','select='+selector,
        '-fps_mode','passthrough','-pix_fmt','rgba','-f','rawvideo','-'])
    rgba=np.frombuffer(frames,'uint8').reshape(len(points),height,width,4)
    errors=[]
    for pos,index in enumerate(points):
        encoded=page.evaluate(FRAME,[index,transparent,not transparent,samples])
        ref=np.asarray(Image.open(io.BytesIO(base64.b64decode(encoded))).convert('RGBA'),np.float32)
        decoded=rgba[pos].astype(np.float32)
        alpha=float(np.abs(ref[:,:,3]-decoded[:,:,3]).mean())
        for pixels in [ref,decoded]:
            pixels[:,:,:3]*=pixels[:,:,3:4]/255
        error=float(np.abs(ref[:,:,:3]-decoded[:,:,:3]).mean())
        assert alpha<2 and error<5,(index,alpha,error)
        errors.append(dict(frame=index,rgb=round(error,4),alpha=round(alpha,4),
                           alphaRange=[int(decoded[:,:,3].min()),int(decoded[:,:,3].max())]))
    return errors


def check(page, file, first, samples=1):
    info=page.evaluate('sceneDesk.info()')
    desc=json.loads(subprocess.check_output(['ffprobe','-v','error','-select_streams','v:0','-show_entries',
        'stream=codec_name,width,height,r_frame_rate,avg_frame_rate:frame=pts_time','-of','json',file]))
    stream=desc['streams'][0]
    pts=[float(f['pts_time']) for f in desc['frames']]
    assert (stream['width'],stream['height'])==(info['width'],info['height'])
    end=first+len(pts)
    assert end<=info['frames'] and (first or end==info['frames'])
    deviation=max(abs(t-i/info['fps']) for i,t in enumerate(pts))
    assert deviation<.0011,deviation
    shots,global_cues=page.evaluate("""()=>{
      const f=sceneDesk.snapshot(),times=t=>(t.captions??[]).map(c=>[c.start,c.end]);
      return [f.shots.map(s=>[s.frames,s.transition?.frames??0,times(s)]),times(f)];
    }""")
    selected={first,end-1,first+len(pts)//2,end-min(len(pts),4)}
    cursor=0
    def caption_points(cues,base):
        for a,b in cues:
            selected.update(i+base for i in (a-1,a,b-1,b) if first<=i+base<end)
    caption_points(global_cues,0)
    for length,overlap,cues in shots:
        start=cursor-overlap
        caption_points(cues,start)
        if cursor:
            selected.update(n for n in (start-1,start,start+overlap//2,cursor-1,cursor) if first<=n<end)
        cursor=start+length
    assert cursor==info['frames']
    image=image_check(page,file,first,sorted(selected),info['width'],info['height'],samples)
    audio=audio_check(page,file,first,end)
    with file.open('rb') as data:
        sha=hashlib.file_digest(data,'sha256').hexdigest()
    return dict(sha256=sha,codec=stream['codec_name'],rate=stream['r_frame_rate'],averageRate=stream['avg_frame_rate'],
                first=first,count=len(pts),maxTimestampError=deviation,
                audio=audio,pixels=image)


def verify(project, videos, offset=0, samples=1):
    with tempfile.TemporaryDirectory() as tmp,sync_playwright() as api,browser_for(api) as browser:
        html=Path(tmp)/'scene.html'
        subprocess.run(['node',HERE/'cli.mjs','scene',project,html],check=True,stdout=subprocess.DEVNULL)
        page=browser.new_page()
        page.goto(html.as_uri())
        page.locator('#shots button').first.wait_for()
        report={'scene':page.evaluate('sceneDesk.info()'),'chrome':browser.version,'videos':{}}
        if samples!=1:report['supersample']=samples
        for file in videos:
            result=check(page,file,offset if file.suffix=='.mov' else 0,samples)
            report['videos'][file.name]=result
            print(file.name,result['count'],result['audio'],max(n['alpha'] for n in result['pixels']),flush=True)
    return report


if __name__=='__main__':
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument('project',type=Path)
    p.add_argument('report',type=Path)
    p.add_argument('videos',type=Path,nargs='+')
    p.add_argument('--mov-start',type=int,default=0)
    p.add_argument('--supersample',type=int,choices=(1,2,4),default=1)
    args=p.parse_args()
    result=verify(args.project,args.videos,args.mov_start,args.supersample)
    args.report.write_text(json.dumps(result,indent=2,ensure_ascii=False)+'\n',encoding='utf8',newline='\n')
