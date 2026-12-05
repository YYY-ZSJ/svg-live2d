"""Replay one saved character's whole mixed cycle in editor, independent player, PNGs and a decoded movie."""
import argparse
import hashlib
import io
import json
import math
import shutil
import subprocess
import tempfile
import zipfile
from pathlib import Path
import numpy as np
from PIL import Image
from playwright.sync_api import sync_playwright
from export_media import export
from observe import HERE,browser_for,open_page,pack
from performance_mouse import apply

FPS=12
SIZE=(252,216)
VIEW=[159,208,378,324]
SETUP=[
    {'op':'project.set','view':VIEW},
    {'op':'motion-clip','id':'first','duration':1.75,'tracks':{'roll':[[0,-2,'linear'],[.7,4,'linear'],[1.75,-3]]}},
    {'op':'motion-layer','id':'lead','clip':'first','start':.25,'end':3,'rate':1,'loop':True,'weight':.65,'fadeIn':.4,'fadeOut':.65},
    {'op':'motion-clip','id':'reply','duration':1,'tracks':{'roll':[[0,3,'linear'],[.4,-5,'linear'],[1,-1]],
        'mouthWide':[[0,.3,'linear'],[.7,-.5,'linear'],[1,.2]]}},
    {'op':'motion-layer','id':'return','clip':'reply','start':.9,'end':3.5,'offset':.9,'rate':-1.25,'loop':True,'weight':.55,
        'fadeIn':.25,'fadeOut':.5,'mode':'add'},
    {'op':'material-set','id':'front-light','owner':'clip','clip':'reply','value':{'target':'hair_front','keys':[
        {'at':0,'multiply':[.86,.92,1.06],'add':[.015,0,.02]},{'at':1,'multiply':[1.1,.81,.84],'add':[.05,.01,0]}]}},
    {'op':'physics-set','id':'ear-roll','target':'mouse_ear_l','driver':'roll','kind':'rotate','root':[263,260],
        'gain':1.5,'frequency':2.8,'damping':.45,'limit':15,'initial':'cycle'},
    {'op':'motion-event','id':'loop-start','name':'新一圈','time':0}]


def curve(keys,t):
    if t<=keys[0][0]:return keys[0][1]
    if t>=keys[-1][0]:return keys[-1][1]
    j=next(i for i,key in enumerate(keys) if key[0]>=t);a,b=keys[j-1],keys[j];u=(t-a[0])/(b[0]-a[0])
    if len(a)<3 or a[2]=='smooth':u=u*u*(3-2*u)
    return a[1]+(b[1]-a[1])*u


def reference_roll(m,t):
    base=curve(m['animation']['tracks']['roll'],t)
    if .25<=t<3:
        local=(t-.25)%1.75;gain=.65*min(1,(t-.25)/.4,(3-t)/.65)
        base+=(curve(SETUP[1]['tracks']['roll'],local)-base)*gain
    if .9<=t<3.5:
        local=(.9-(t-.9)*1.25)%1
        if t!=.9 and abs(local)<1e-10:local=1
        gain=.55*min(1,(t-.9)/.25,(3.5-t)/.5)
        base+=gain*curve(SETUP[3]['tracks']['roll'],local)
    return max(-5,min(5,base))


def rgb(data):
    im=Image.open(io.BytesIO(data)).convert('RGBA');white=Image.new('RGBA',im.size,'white');white.alpha_composite(im)
    return np.array(white.convert('RGB')).astype(np.int16)


def browser_frames(browser,saved,tmp,project):
    ed=tmp/'editor.html';pack(project,ed,'editor')
    editor=open_page(browser,ed,SIZE)
    editor.evaluate('studio.seek(1.75)')
    with editor.expect_download() as d:editor.locator('#save').evaluate('button=>button.click()')
    d.value.save_as(saved)
    player_file=tmp/'player.html';pack(saved,player_file);player=open_page(browser,player_file,SIZE)
    for page in [editor,player]:
        w=page.evaluate('studio.snapshot().workspace');assert w['time']==1.75 and not w['playing'] and w['mode']=='animation'
    assert player.evaluate('studio.observe()')==editor.evaluate('studio.observe()')
    frames=[];reports=[];m=json.loads(saved.read_text(encoding='utf8'));duration=m['animation']['duration']
    for i in range(round(duration*FPS)):
        t=i/FPS;e=editor.evaluate('t=>studio.seek(t)',t);p=player.evaluate('t=>studio.seek(t)',t)
        assert e==p and abs(e['pose']['roll']-reference_roll(m,t))<1e-10,t
        one,two=[rgb(page.screenshot()) for page in [editor,player]]
        assert np.array_equal(one,two),(t,np.abs(one-two).max())
        frames.append(one);reports.append(e)
    for i in [len(frames)-1,29,12,5,0,44,17,0]:
        assert player.evaluate('t=>studio.seek(t)',i/FPS)==reports[i] and np.array_equal(frames[i],rgb(player.screenshot()))
    finish=player.evaluate('t=>studio.seek(t)',duration)
    assert finish['pose']==reports[0]['pose'] and np.array_equal(frames[0],rgb(player.screenshot()))
    seam=max(abs(x[k]-y[k]) for x,y in zip(finish['physics'],reports[0]['physics']) for k in ['position','velocity','offset'])
    assert seam<1e-8,seam
    player.evaluate("""()=>{window.cycleHits=[];addEventListener('studio-motion-event',e=>cycleHits.push(e.detail.name));
        studio.seek(4.7);studio.play();}""")
    player.wait_for_function("cycleHits.length&&Number(document.querySelector('#time').value)<1")
    player.evaluate('studio.pause()');assert player.evaluate('cycleHits')==['新一圈']
    editor.close();player.close()
    return frames,{'workspaceTime':1.75,'seamPhysicsMax':seam,'seamPixels':0,'editorPlayerPixelDifferences':0,
        'scrubIndices':[59,29,12,5,0,44,17,0],'liveSeamEventCount':1,
        'maxAbsoluteSpringVelocities':{s['id']:max(abs(v['physics'][j]['velocity']) for v in reports) for j,s in enumerate(reports[0]['physics'])}}


def verify(out):
    with tempfile.TemporaryDirectory() as t:
        tmp=Path(t);before=tmp/'cycle.json';shutil.copyfile(HERE/'examples/performance-evidence/mouse-speech.svgrig.json',before);apply(before,SETUP)
        saved=tmp/'saved.json'
        with sync_playwright() as api,browser_for(api) as browser:truth,report=browser_frames(browser,saved,tmp,before)
        opts={'width':SIZE[0],'height':SIZE[1],'start':0,'end':5,'fps':FPS}
        png=tmp/'frames.zip';movie=tmp/'movie.mp4';export(saved,png,{**opts,'format':'png-sequence'});export(saved,movie,{**opts,'format':'mp4'})
        info=json.loads(subprocess.check_output(['ffprobe','-v','error','-show_streams','-of','json',str(movie)]))
        video=next(s for s in info['streams'] if s['codec_type']=='video');sound=next(s for s in info['streams'] if s['codec_type']=='audio')
        assert int(video['nb_frames'])==len(truth) and float(video['duration'])==float(sound['duration'])==5
        decoded=np.frombuffer(subprocess.check_output(['ffmpeg','-v','error','-i',str(movie),'-map','0:v:0','-f','rawvideo','-pix_fmt','rgb24','-']),dtype=np.uint8).reshape(-1,SIZE[1],SIZE[0],3)
        assert len(decoded)==len(truth);metrics=[]
        with zipfile.ZipFile(png) as archive:
            rows=json.loads(archive.read('frames.json'))['frames']
            for i,frame in enumerate(truth):
                row=rows[i];assert row['time']==i/FPS
                pre=rgb(archive.read(row['name']));pngdelta=np.abs(pre-frame)
                assert pngdelta.max()<=2,(i,pngdelta.max(),pngdelta.mean())
                delta=np.abs(decoded[i]-frame);mean=float(delta.mean());p95=float(np.percentile(delta,95))
                assert mean<4 and p95<14,(i,mean,p95)
                metrics.append({'i':i,'t':row['time'],'pngMax':int(pngdelta.max()),'mp4MeanRgb':round(mean,4),'mp4P95Rgb':p95})
        # A temporally shifted movie must not pass solely because the poses are similar.
        shifted=[]
        for i in range(1,len(truth)):
            if np.abs(truth[i]-truth[i-1]).mean()>4:
                own=np.abs(decoded[i]-truth[i]).mean();prior=np.abs(decoded[i]-truth[i-1]).mean()
                assert own<prior;shifted.append(i)
        assert len(shifted)>10
        report.update({'fps':FPS,'frames':metrics,'differentFromPreviousAt':shifted,'mp4Time':video['duration'],'aacTime':sound['duration'],
            'pngSha256':hashlib.sha256(png.read_bytes()).hexdigest(),'sourceSha256':hashlib.sha256(before.read_bytes()).hexdigest()})
        shutil.copyfile(movie,out/'cycle.mp4')
        strip=Image.new('RGB',(SIZE[0]*4,SIZE[1]))
        for j,i in enumerate([0,14,25,37]):strip.paste(Image.fromarray(truth[i].astype('uint8')),(SIZE[0]*j,0))
        strip.save(out/'cycle.png')
    return report


if __name__=='__main__':
    args=argparse.ArgumentParser(description=__doc__);args.add_argument('output',type=Path);out=args.parse_args().output.resolve();out.mkdir(parents=True,exist_ok=True)
    report=verify(out);(out/'cycle.json').write_text(json.dumps(report,indent=2),encoding='utf8')
    (out/'setup.json').write_text(json.dumps({'op':'batch','commands':SETUP},indent=2),encoding='utf8');print(len(report['frames']),report['seamPhysicsMax'])
