"""Mux sequential Studio PNGs and the native timeline's stereo mix with local FFmpeg."""
import json
import math
import re
import shutil
import subprocess
import tempfile
import zipfile
from contextlib import closing


def _archived_frames(directory,download,options):
    """Compatibility for programmatic callers that supply only a download callback."""
    path=directory/'frames.zip'
    download(path,options)
    with zipfile.ZipFile(path) as archive:
        manifest=json.loads(archive.read('frames.json'))
        rows=manifest['frames']
        start=rows[0]['time']
        end=rows[-1]['time']+rows[-1]['duration']
        info={**manifest,'count':len(rows),'rate':48000,'ticks':round((end-start)*48000)}
        if 'frameRange' in options:
            offset=math.floor(start*48000+.5)
            info.update(first=options['frameRange'][0],offset=offset,ticks=math.floor(end*48000+.5)-offset)
        yield info
        for i,frame in enumerate(rows,1):
            name=f'frame-{i:06d}.png'
            if frame['name']!=name:raise ValueError('PNG 序列帧号不连续')
            yield archive.read(name)


def movie_background(color):
    if not isinstance(color,str) or not re.fullmatch('#?[0-9a-fA-F]{6}',color):
        raise ValueError('--background 需要六位 RGB 颜色，例如 172439')
    return color.removeprefix('#').upper()


def _command(ffmpeg,info,audio,path,background=None):
    color='white' if background is None else '0x'+movie_background(background)
    width,height=[math.ceil(info[k]/2)*2 for k in ('width','height')]
    fps,rate=info['fps'],info['rate']
    # Keep the AAC track even if the selected interval has no active voice.
    track=['-i',str(audio)] if audio is not None else ['-f','lavfi','-i',
        f"anullsrc=r={rate}:cl=stereo,atrim=end_sample={info['ticks']},aformat=sample_fmts=s16"]
    # Without B-frames packet order equals display order. End the last packet
    # on the exact PCM tick instead of rounding the partial frame twice.
    duration=f"setts=duration='if(eq(N,{info['count']-1}),{info['ticks']}-PTS,DURATION)'"
    if 'first' in info:
        # A fractional frame period changes rounding phase when a cut starts
        # away from zero. Keep all packet edges on the source mixer's clock.
        def tick(frame):
            return f"round(({info['first']}+{frame})/{fps}*{rate})-{info['offset']}"
        start=tick('N')
        stop=f"if(eq(N,{info['count']-1}),{info['ticks']},{tick('N+1')})"
        duration=f"setts=ts='{start}':duration='{stop}-({start})'"
    return [ffmpeg,'-nostdin','-v','error','-xerror','-f','image2pipe','-framerate',str(fps),'-c:v','png','-i','pipe:0',
        *track,'-f','lavfi','-i',f'color=c={color}:s={width}x{height}:r={fps}',
        '-filter_complex','[2:v][0:v]overlay=shortest=1:format=auto,format=yuv420p[v]','-map','[v]','-map','1:a:0',
        '-c:v','libx264','-preset','fast','-crf','16','-bf','0','-enc_time_base:v',f'1:{rate}','-fps_mode:v','passthrough',
        '-video_track_timescale',str(rate),'-bsf:v',duration,'-c:a','aac','-b:a','192k','-movflags','+faststart',str(path)]


def _encoder_error(log,code):
    log.seek(0)
    message=' '.join(log.read(2048).decode('utf8','replace').split())
    return RuntimeError(f'FFmpeg 编码失败 ({code}) '+message[:192])


def _encode(command,directory,frames,count,progress):
    # Stderr must not fill an unread pipe while the writer waits on stdin.
    with tempfile.TemporaryFile(dir=directory) as log, subprocess.Popen(command,stdin=subprocess.PIPE,
            stdout=subprocess.DEVNULL,stderr=log,bufsize=0) as process:
        try:
            written=0
            for image in frames:
                if written==count:raise ValueError('导出画面超过预定帧数')
                if not image:raise ValueError('导出画面为空，帧号 '+str(written+1))
                pending=memoryview(image)
                while pending:
                    n=process.stdin.write(pending)
                    if not n:raise BrokenPipeError()
                    pending=pending[n:]
                written+=1
                progress('render',written,count)
            if written!=count:raise ValueError(f'帧流提前结束，收到 {written} / {count} 帧')
            progress('encode')
            process.stdin.close()
            while True:
                try:
                    process.wait(timeout=1)
                    break
                except subprocess.TimeoutExpired:
                    progress('encode')
            if process.returncode:raise _encoder_error(log,process.returncode)
        except BrokenPipeError as error:
            process.stdin.close()
            raise _encoder_error(log,process.wait()) from error
        except BaseException:
            if process.poll() is None:process.kill()
            raise


def movie(directory,download,options,*,stream=None,progress=None):
    if options.get('includeEnd') or options.get('time') is not None or options.get('pose') is not None:
        raise ValueError('MP4 使用半开时间区间，每个画面按指定帧率展示')
    ffmpeg=shutil.which('ffmpeg')
    if not ffmpeg:raise FileNotFoundError('导出 MP4 需要 FFmpeg，请将其可执行文件加入 PATH。浏览器可直接导出 PNG、GIF 和 WAV。')
    if progress is None:progress=lambda *_:None
    audio=directory/'audio.wav'
    settings={**options,'format':'png-sequence'}
    background=settings.pop('background',None)
    parts=stream(settings) if stream else _archived_frames(directory,download,settings)
    path=directory/'result.mp4'
    with closing(parts):
        info=next(parts)
        progress('audio',0,info['count'])
        sound={k:options[k] for k in ('start','end') if k in options}
        if 'frameRange' in options:sound.update(frameRange=options['frameRange'],fps=info['fps'])
        mix=download(audio,{'format':'wav',**sound})
        if stream and isinstance(mix,dict) and 'silent' in mix:
            if mix['rate']!=info['rate'] or mix['frames']!=info['ticks']:
                raise ValueError('混音与画面时钟不一致')
            if mix['silent']:audio=None
        progress('render',0,info['count'])
        _encode(_command(ffmpeg,info,audio,path,background),directory,parts,info['count'],progress)
    if not path.is_file() or not path.stat().st_size:raise RuntimeError('FFmpeg 没有生成有效成片')
    return path
