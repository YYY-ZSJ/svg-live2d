"""Compare the complete Studio MP4 export with and without native PNG delivery."""
import argparse
import hashlib
import json
import math
import subprocess
import tempfile
import time
from contextlib import closing
from pathlib import Path
from unittest.mock import patch

from PIL import Image
import export_media
import test_export_media as fixture
from benchmark_batch import peak_working_set
from export_progress import read_progress
from test_export_movie_stream import animated_project,rgba,stream_data

# Use distinct semi-transparent texels, a vector clip, gradient and alpha mask.
def textile(folder):
    linen=Image.new('RGBA',(192,96))
    linen.putdata([(248,220,184,48+(x%4)*17) if y%5 else (32,61,103,140) for y in range(96) for x in range(192)])
    linen.save(folder/'linen.png')
    dots=Image.new('RGBA',(96,48))
    dots.putdata([(16,84,122,188 if (x%12-6)**2+(y%12-6)**2<=10 else 0) for y in range(48) for x in range(96)])
    dots.save(folder/'dots.png')
    swatches="""<image id="weave" href="linen.png" x="9" y="15" width="78" height="39"/>
    <image id="dots" href="dots.png" x="11" y="16" width="72" height="36" opacity=".61"/>"""
    with patch.object(fixture,'ART',fixture.ART.replace('<path d="M12',swatches+'<path d="M12')):
        source=fixture.setup(folder)
    model=json.loads(source.read_bytes())
    actor=json.loads(animated_project(folder/'actor.json').read_bytes())
    model['resources'].update(actor['resources'])
    duration=12.5
    layers=[layer for layer in actor['animation']['layers'] if layer['clip']=='pulse']
    for layer in layers:layer['end']=duration if layer['rate']>0 else duration-.25
    tracks=[[i*.25,.48+.31*math.sin(i*.53)+.12*math.sin(i*.129+1),'linear'] for i in range(51)]
    model['animation']=dict(duration=duration,loop=False,tracks={'bend':tracks},layers=layers,
        clips=[clip for clip in actor['animation']['clips'] if clip['id']=='pulse'])
    source.write_text(json.dumps(model),encoding='utf8')
    return source


def decoded_digest(path,audio):
    args=['-map','0:a','-f','s16le'] if audio else ['-map','0:v','-pix_fmt','rgba','-f','rawvideo']
    with subprocess.Popen(['ffmpeg','-v','error','-i',path,*args,'pipe:1'],stdout=subprocess.PIPE) as p:
        digest=hashlib.file_digest(p.stdout,'sha256').hexdigest()
        if p.wait():raise RuntimeError('ffmpeg decode failed')
        return digest


def run(project,out,settings,fast):
    tag='accelerated' if fast else 'standard'
    movie=out/(tag+'.mp4')
    progress=out/(tag+'.json')
    raw=export_media.render_parts
    frames=[]
    stats={}
    def capture(page,stage,opts,**kwargs):
        if not fast:page.evaluate('globalThis.createImageBitmap=undefined')
        browser=page.context.browser
        with closing(raw(page,stage,opts,**kwargs)) as parts:
            stats['clock']=next(parts)
            yield stats['clock']
            for image in parts:
                # With supersampling the final PNG is deterministic. Otherwise
                # its compression can differ, so compare decoded channels.
                data=image if settings['supersample']>1 else rgba(image)
                frames.append(hashlib.sha256(data).digest())
                yield image
        stats['usedNative']=stage._capture is not None
        stats['peakProcessBytes']=peak_working_set(browser.new_browser_cdp_session()) if browser.browser_type.name=='chromium' else None
    native=export_media.DisplayRaster
    def stage(browser,*,movie):return native(browser,movie=fast and movie)
    with patch.object(export_media,'render_parts',capture),patch.object(export_media,'DisplayRaster',stage):
        start=time.perf_counter()
        result=export_media.export(project,movie,dict(settings,progress=progress))
        stats['seconds']=round(time.perf_counter()-start,4)
    state=read_progress(progress)
    assert state['phase']=='done' and state['frame']==state['frames']==len(frames)
    assert len(frames)>1 and all(a!=b for a,b in zip(frames,frames[1:]))
    info=stream_data(movie)
    clock=stats.pop('clock')
    assert int(info['video']['nb_frames'])==clock['count']==len(frames)
    for kind in ('audio','video'):
        assert info[kind]['time_base']==f"1/{clock['rate']}"
        assert info[kind]['duration_ts']==clock['ticks']
    return dict(stats,frames=len(frames),distinct=len(set(frames)),source=hashlib.sha256(b''.join(frames)).hexdigest(),
        rgba=decoded_digest(movie,False),pcm=decoded_digest(movie,True),mp4=result['outputSha256'],bytes=result['bytes'],
        durationTicks={kind:stream['duration_ts'] for kind,stream in info.items()})


def verify(out,samples,end,fast_first=False):
    out.mkdir(parents=True)
    settings=dict(format='mp4',width=960,height=720,start=.137,end=end,fps=12,supersample=samples)
    with tempfile.TemporaryDirectory(dir=out) as folder:
        project=textile(Path(folder))
        runs={fast:run(project,out,settings,fast) for fast in [fast_first,not fast_first]}
    before,after=runs[False],runs[True]
    for key in ['frames','distinct','source','rgba','pcm','mp4','durationTicks']:
        assert before[key]==after[key],key
    result={'options':settings,'fastFirst':fast_first,'before':before,'after':after}
    (out/'report.json').write_text(json.dumps(result,indent=2),encoding='utf8')
    print(json.dumps(result))


if __name__=='__main__':
    cli=argparse.ArgumentParser(description=__doc__)
    cli.add_argument('output',type=Path)
    cli.add_argument('--samples',type=int,default=2,choices=(1,2,4))
    cli.add_argument('--end',type=float,default=12.347)
    cli.add_argument('--fast-first',action='store_true')
    args=cli.parse_args()
    verify(args.output,args.samples,args.end,args.fast_first)
