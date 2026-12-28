"""Exercise the movie clock and encoder beyond the ZIP entry count, without a browser."""
import io
import json
import subprocess
import tempfile
import time
import wave
from itertools import repeat
from pathlib import Path

from PIL import Image
from export_movie import movie


def verify(directory):
    script="""import {movieClock} from './export-media.mjs';
    console.log(JSON.stringify(movieClock(65535/2400,{fps:2400})));"""
    clock=json.loads(subprocess.check_output(['node','--input-type=module','-e',script],cwd=Path(__file__).parent))
    assert clock['count']==65535
    buffer=io.BytesIO()
    Image.new('RGBA',(8,8),(22,114,195,181)).save(buffer,format='PNG')

    def frames(options):
        assert options['format']=='png-sequence'
        yield dict(clock,width=8,height=8)
        yield from repeat(buffer.getvalue(),clock['count'])

    def audio(path,options):
        assert options['format']=='wav'
        with wave.open(str(path),'wb') as writer:
            writer.setnchannels(2)
            writer.setsampwidth(2)
            writer.setframerate(clock['rate'])
            writer.writeframes(bytes(4*clock['ticks']))

    start=time.perf_counter()
    result=movie(directory,audio,{'format':'mp4','fps':clock['fps']},stream=frames)
    seconds=time.perf_counter()-start
    raw=subprocess.check_output(['ffprobe','-v','error','-select_streams','v:0','-count_frames',
        '-show_entries','stream=nb_read_frames,time_base,duration_ts','-of','json',result])
    stream=json.loads(raw)['streams'][0]
    assert int(stream['nb_read_frames'])==clock['count']
    assert stream['time_base']=='1/48000' and stream['duration_ts']==clock['ticks']
    assert not (directory/'frames.zip').exists() and not any(directory.glob('frame-*.png'))
    return dict(stream,bytes=result.stat().st_size,encodeSeconds=round(seconds,3))


if __name__=='__main__':
    with tempfile.TemporaryDirectory() as folder:
        print(json.dumps(verify(Path(folder))))
