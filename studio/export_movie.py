"""Mux exact Studio frames and the native timeline's stereo mix with local FFmpeg."""
import json
import math
import shutil
import subprocess
import zipfile


def movie(directory, download, options):
    if options.get('includeEnd') or options.get('time') is not None or options.get('pose') is not None:
        raise ValueError('MP4 使用半开时间区间，每个画面按指定帧率展示')
    ffmpeg=shutil.which('ffmpeg')
    if not ffmpeg:raise FileNotFoundError('导出 MP4 需要 FFmpeg，请将其可执行文件加入 PATH。浏览器可直接导出 PNG、GIF 和 WAV。')
    frames = directory / 'frames.zip'
    download(frames, {**options, 'format': 'png-sequence'})
    audio = directory / 'audio.wav'
    download(audio, {k: v for k, v in {**options, 'format': 'wav'}.items() if k in ('format', 'start', 'end')})
    with zipfile.ZipFile(frames) as archive:
        manifest = json.loads(archive.read('frames.json'))
        for i, frame in enumerate(manifest['frames'], 1):
            name = f'frame-{i:06d}.png'
            if frame['name'] != name:
                raise ValueError('PNG 序列帧号不连续')
            (directory / name).write_bytes(archive.read(name))
    rate = manifest['fps']
    width, height = [math.ceil(manifest[k] / 2) * 2 for k in ('width', 'height')]
    last = manifest['frames'][-1]
    # x264 without B-frames preserves display order. Set the final packet's true duration even for a partial frame.
    ticks = 48000
    packet_duration = f"setts=duration='if(eq(N,{len(manifest['frames'])-1}),{round(last['duration']*ticks)},DURATION)'"
    path = directory / 'result.mp4'
    subprocess.run([ffmpeg, '-nostdin', '-v', 'error', '-framerate', str(rate), '-i', str(directory / 'frame-%06d.png'),
        '-i', str(audio), '-f', 'lavfi', '-i', f'color=c=white:s={width}x{height}:r={rate}',
        '-filter_complex', '[2:v][0:v]overlay=shortest=1:format=auto,format=yuv420p[v]', '-map', '[v]', '-map', '1:a:0',
        '-c:v', 'libx264', '-preset', 'fast', '-crf', '16', '-bf', '0', '-enc_time_base:v', '1:48000', '-fps_mode:v', 'passthrough',
        '-video_track_timescale', str(ticks), '-bsf:v', packet_duration, '-c:a', 'aac', '-b:a', '192k',
        '-movflags', '+faststart', str(path)], check=True)
    return path
