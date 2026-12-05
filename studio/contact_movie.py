"""Side-by-side, equally timed contact study frames from the two editable projects."""
import argparse
import json
import os
import shutil
import subprocess
import tempfile
import zipfile
from io import BytesIO
from pathlib import Path

from PIL import Image, ImageDraw
from export_media import export
from contact_case import P

def movie(broken,fixed,output,view):
    fps=P['action']['fps'];width=360;height=round(width*view[3]/view[2]/2)*2
    ffmpeg=shutil.which('ffmpeg')
    if not ffmpeg:raise RuntimeError('生成对照视频需要 FFmpeg')
    with tempfile.TemporaryDirectory(dir=output.parent) as d:
        tmp=Path(d)
        def frames(project,name):
            file=tmp/(name+'.zip')
            export(project,file,{'format':'png-sequence','view':view,'width':width,'height':height,'fps':fps,'start':0,'end':4})
            return zipfile.ZipFile(file)
        target=tmp/'side-by-side.mp4'
        with frames(broken,'a') as a,frames(fixed,'b') as b:
            take=json.loads(a.read('frames.json'))
            assert take['frames']==json.loads(b.read('frames.json'))['frames']
            assert len(take['frames'])==P['action']['samples']-1
            codec=[ffmpeg,'-nostdin','-v','error','-f','rawvideo','-pix_fmt','rgb24','-s',f'{width*2}x{height+24}',
                    '-framerate',str(fps),'-i','-','-an','-c:v','libx264','-pix_fmt','yuv420p','-crf','17','-movflags','+faststart',str(target)]
            with subprocess.Popen(codec,stdin=subprocess.PIPE) as process:
                for row in take['frames']:
                    board=Image.new('RGB',(width*2,height+24),'#efeeeb')
                    ImageDraw.Draw(board).text((8,5),'A  |  Prior binding',fill='#30302d')
                    ImageDraw.Draw(board).text((width+8,5),'B  |  Reviewed contacts',fill='#30302d')
                    for x,z in [(0,a),(width,b)]:
                        with Image.open(BytesIO(z.read(row['name']))) as im:
                            src=im.convert('RGBA');board.paste(src,(x,24),src.getchannel('A'))
                    process.stdin.write(board.tobytes())
                process.stdin.close()
                if process.wait():raise RuntimeError('编码接触对照失败')
        os.replace(target,output)
    return {'frames':len(take['frames']),'fps':fps,'view':view,'size':[width*2,height+24]}

if __name__=='__main__':
    p=argparse.ArgumentParser(description=__doc__);p.add_argument('before',type=Path);p.add_argument('after',type=Path);p.add_argument('output',type=Path)
    p.add_argument('--view',type=float,nargs=4,default=[380,435,500,710]);a=p.parse_args()
    print(json.dumps(movie(a.before,a.after,a.output,a.view)))
