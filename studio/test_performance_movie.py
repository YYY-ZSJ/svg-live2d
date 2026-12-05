"""Verify original speech, reverse and overlapping mix, AAC timestamps and matching MP4 image frames."""
import argparse
import io
import json
import shutil
import subprocess
import tempfile
import wave
from pathlib import Path
import numpy as np
from PIL import Image
from export_media import export
from performance_mouse import apply


def pcm(path):
    with wave.open(str(path)) as f:
        rate=f.getframerate();count=f.getnframes();a=np.frombuffer(f.readframes(count),dtype='<i2').reshape(-1,f.getnchannels())
    return a.astype(np.float64)/32768,rate


def test(canonical,out,tmp):
    start,end,fps=0,3.11,12
    view=[166,250,370,312];width,height=300,252
    project=tmp/'reverse.json';shutil.copyfile(canonical,project);apply(project,[{'op':'motion-layer','id':'echo','enabled':True}])
    m=json.loads(project.read_text(encoding='utf8'));wav=tmp/'mix.wav';mp4=tmp/'mix.mp4'
    export(project,wav,{'format':'wav','start':start,'end':end})
    data,rate=pcm(wav);source,hz=pcm(out/'line.wav')
    t=np.arange(len(data))/rate;wanted=np.zeros(len(t))
    for l in m['animation']['layers']:
        if l['clip']!='dialogue':continue
        phase=l['offset']+(t-l['start'])*l['rate'];active=(t>=l['start'])&(t<l['end'])&(phase>=0)&(phase<len(source)/hz if l['rate']>0 else phase<=len(source)/hz)
        weight=np.full(len(t),l['weight'])
        if l['fadeIn']:weight*=np.minimum(1,(t-l['start'])/l['fadeIn'])
        if l['fadeOut']:weight*=np.minimum(1,(l['end']-t)/l['fadeOut'])
        index=phase[active]*hz-(1 if l['rate']<0 else 0)
        wanted[active]+=weight[active]*np.interp(index,np.arange(len(source)),source[:,0])
    assert data.shape==(round((end-start)*48000),2) and rate==48000
    assert (data[:,0]==data[:,1]).all()
    err=float(np.max(np.abs(data[:,0]-wanted)));assert err<=1.1/32768,err
    opts={'format':'mp4','start':start,'end':end,'fps':fps,'width':width,'height':height,'view':view}
    export(project,mp4,opts)
    info=json.loads(subprocess.check_output(['ffprobe','-v','error','-show_streams','-of','json',str(mp4)]))
    vid=next(s for s in info['streams'] if s['codec_type']=='video');audio=next(s for s in info['streams'] if s['codec_type']=='audio')
    assert (vid['codec_name'],audio['codec_name'])==('h264','aac') and (vid['width'],vid['height'])==(width,height)
    assert int(vid['nb_frames'])==38 and abs(float(vid['start_time']))<=1/48000 and abs(float(audio['start_time']))<=1/48000,(vid,audio)
    assert abs(float(vid['duration'])-end)<=1/48000 and abs(float(audio['duration'])-end)<.0011,(vid['duration'],audio['duration'])
    encoded=np.frombuffer(subprocess.check_output(['ffmpeg','-v','error','-i',str(mp4),'-map','0:a:0','-f','f32le','-ac','2','-ar','48000','-']),dtype='<f4').reshape(-1,2)
    n=min(len(encoded),len(data));a,b=data[:n,0],encoded[:n,0]
    def similarity(lag):
        left,right=(a[:-lag],b[lag:]) if lag>0 else ((a[-lag:],b[:lag]) if lag<0 else (a,b))
        return float(np.sum(left*right)/np.sqrt(np.sum(left*left)*np.sum(right*right)))
    lags=range(-30,31);align=max(lags,key=similarity);corr=similarity(0)
    assert abs(align)<=1 and corr>.985,(align,corr)
    png=tmp/'reference.png';export(project,png,{'format':'png','width':width,'height':height,'view':view,'time':1})
    with Image.open(png).convert('RGBA') as expected:
        white=Image.new('RGBA',expected.size,'white');white.alpha_composite(expected)
    frame=Image.open(io.BytesIO(subprocess.check_output(['ffmpeg','-v','error','-i',str(mp4),'-vf',f'select=eq(n\\,{fps})',
        '-frames:v','1','-c:v','png','-f','image2pipe','-']))).convert('RGB')
    rgb=float(np.mean(np.abs(np.array(frame,dtype=float)-np.array(white.convert('RGB'),dtype=float))));assert rgb<5,(rgb,align)
    shutil.copyfile(mp4,out/'speech-mix.mp4')
    normal=tmp/'normal.mp4';export(canonical,normal,opts);shutil.copyfile(normal,out/'speech.mp4')
    return {'interval':[start,end],'fps':fps,'frames':int(vid['nb_frames']),'audioSamples':len(data),'audioRate':rate,
        'sourceAndReverseMixMaxError':err,'videoSeconds':vid['duration'],'audioSeconds':audio['duration'],'aacBestLagSamples':align,
        'aacCorrelation':corr,'poseAt1sRgbMeanError':rgb,'hasBFrames':vid['has_b_frames']}


if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__);parser.add_argument('evidence',type=Path);out=parser.parse_args().evidence.resolve()
    with tempfile.TemporaryDirectory() as temp:report=test(out/'mouse-speech.svgrig.json',out,Path(temp))
    (out/'movie.json').write_text(json.dumps(report,indent=2),encoding='utf8');print(json.dumps(report))
