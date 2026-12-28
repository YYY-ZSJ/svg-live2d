"""Rebuild the locked A/B/C runs, check all 49 saved measurements and retain their source projects and movies."""
import argparse
import hashlib
import json
import shutil
import subprocess
import tempfile
import zipfile
from pathlib import Path
import numpy as np
from PIL import Image,ImageDraw
from playwright.sync_api import sync_playwright
from import_svg import import_project
from observe import browser_for,open_page,screenshot
from verify_cohort_motion import setup
from verify_head import picture
from verify_structure import write
from verify_structure_cohort import BASE,CLI
from vision_capture import grab

def pack_bytes(archive,name,source):
    entry=zipfile.ZipInfo(name,(1980,1,1,0,0,0));entry.compress_type=zipfile.ZIP_DEFLATED
    archive.writestr(entry,source.read_bytes())

def mark_points(rgb,rows,out):
    im=Image.fromarray(rgb);draw=ImageDraw.Draw(im)
    for row in rows:
        x,y=row['xy'];pred=row['prediction']
        ink='#1a814d' if pred==row['reference'] else '#b84236' if pred!='unknown' else '#d79114'
        draw.ellipse((x-4,y-4,x+4,y+4),outline='white',width=3)
        draw.ellipse((x-3,y-3,x+3,y+3),outline=ink,width=2)
    im.save(out/'points.png')


def movie(pages,result,out):
    cell=256;height=344;size=(cell*3,height);frames=hashlib.sha256()
    command=['ffmpeg','-v','error','-y','-f','rawvideo','-pixel_format','rgb24','-video_size',f'{size[0]}x{size[1]}','-framerate','24','-i','-',
             '-an','-c:v','libx264','-preset','fast','-crf','18','-pix_fmt','yuv420p',str(out/'replay.mp4')]
    x,y,r,b=result['roiPixels'];refs={};peak=0
    with subprocess.Popen(command,stdin=subprocess.PIPE) as encoder:
        try:
            for step in range(len(result['frames'])):
                pics={}
                for k,page in pages.items():
                    page.evaluate('t=>studio.seek(t)',step/24);pics[k]=picture(screenshot(page))
                    if step==0:refs[k]=np.asarray(pics[k]).astype('int16')
                expected=np.asarray(pics['B']).astype('int16');row=result['frames'][step];frame=Image.new('RGB',size,'#f8f7f5');d=ImageDraw.Draw(frame)
                for col,(k,pic) in enumerate(pics.items()):
                    pix=np.asarray(pic).astype('int16')
                    roi_difference=int((np.abs(pix[y:b,x:r]-expected[y:b,x:r]).max(axis=2)>8).sum())
                    animated=int((np.abs(pix-refs[k]).max(axis=2)>8).sum())
                    peak=max(peak,abs(roi_difference-row[k]['roiPixelsGT8']),abs(animated-row[k]['animatedPixelsGT8']))
                    thumb=pic.copy();thumb.thumbnail((cell-6,height-30),Image.Resampling.LANCZOS);left=col*cell+(cell-thumb.width)//2;top=3
                    frame.paste(thumb,(left,top));q=ImageDraw.Draw(frame)
                    sx=thumb.width/pic.width;sy=thumb.height/pic.height
                    q.rectangle((left+x*sx,top+y*sy,left+r*sx,top+b*sy),outline='#c78136',width=1)
                    label={'A':'A  Fine labels','B':'B  Reviewed part','C':'C  Material vote'}[k]
                    if not result['bindings'][k]['bindingApplied']:label+=' / no candidate'
                    d.text((col*cell+8,height-19),label,fill='#302a23')
                if step<len(result['frames'])-1:
                    raw=frame.tobytes();encoder.stdin.write(raw);frames.update(raw)
        finally:encoder.stdin.close()
        if encoder.wait():raise RuntimeError('视频编码失败')
    if peak:raise ValueError(f'本次回放和冻结运行的像素计数不同 {peak}')
    return {'rawFramesSha256':frames.hexdigest(),'videoSha256':hashlib.sha256((out/'replay.mp4').read_bytes()).hexdigest(),'encodedFrames':48,
            'remeasuredPoses':49,'maxDifferenceFromFirstPassCounts':peak}


def export_case(case,registered,out,archive):
    src=case/registered['original'];m=import_project(src);ref=json.loads((case/'reference.json').read_bytes());initial=json.loads((out/'result.json').read_bytes())
    assert initial['sourceSha256']==registered['originalSha256'];want=initial['motion']
    with tempfile.TemporaryDirectory() as folder:
        t=Path(folder);source=t/'source.json';write(source,m);rgb,codes,names=grab(source,m['view'],max(ref['rasterSize']))
        assert hashlib.sha256(rgb.tobytes()).hexdigest()==registered['rgbSha256']
        mark_points(rgb,initial['rows']['consensusNative'],out)
        baseline=t/'fine.json';updated=t/'consensus.json';subprocess.run([*CLI,'analyze',str(source),str(updated),'--baseline',str(baseline)],check=True,stdout=subprocess.DEVNULL)
        players={}
        for k,inputfile in [('A',baseline),('B',updated),('C',updated)]:
            id_,file,html=setup(t,m,json.loads(inputfile.read_bytes()),ref,codes,names,k)
            assert id_==want['bindings'][k]['selected']
            pack_bytes(archive,case.name+'/'+k+'.svgrig.json',file)
            players[k]=html
        with sync_playwright() as api,browser_for(api) as browser:
            pages={k:open_page(browser,html,tuple(want['viewport'])) for k,html in players.items()}
            return movie(pages,want,out)


def main():
    ap=argparse.ArgumentParser(description=__doc__);ap.add_argument('results',type=Path);args=ap.parse_args();reg=json.loads((BASE/'freeze.json').read_bytes())
    if not shutil.which('ffmpeg'):raise RuntimeError('需要 ffmpeg/libx264')
    made={};bundle=args.results/'editable-projects.zip';draft=bundle.with_suffix('.partial')
    with zipfile.ZipFile(draft,'w',compression=zipfile.ZIP_DEFLATED) as archive:
        pack_bytes(archive,'作品与许可.md',BASE/'README.md')
        for name,case in reg['cases'].items():
            made[name]=export_case(BASE/name,case,args.results/name,archive);print(name,made[name],flush=True)
    draft.replace(bundle)
    write(args.results/'media.json',{'projectArchiveSha256':hashlib.sha256(bundle.read_bytes()).hexdigest(),'cases':made})


if __name__=='__main__':main()
