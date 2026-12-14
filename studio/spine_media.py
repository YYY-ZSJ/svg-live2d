"""将成片解码为无缩放 PNG，和 Studio 共用 Spine 时间轴及图集写入器。"""
import hashlib
import json
import math
import os
import shutil
import subprocess
import tempfile
from fractions import Fraction
from pathlib import Path
from zipfile import ZipFile

from PIL import Image


FINISHED_FORMATS = {'.mp4', '.webm', '.gif', '.zip'}


def _video_timing(source, inputs):
    fields = ('stream=codec_name,time_base,duration_ts,avg_frame_rate:stream_tags=alpha_mode:'
              'frame=best_effort_timestamp,duration,pkt_duration')
    raw = subprocess.check_output(['ffprobe', '-v', 'error', '-select_streams', 'v:0',
                                   '-show_entries', fields, '-of', 'json', *inputs, source])
    probe = json.loads(raw)
    frames = probe.get('frames')
    if not frames or any('best_effort_timestamp' not in frame for frame in frames):
        raise ValueError('成片没有可用画面或缺少逐帧时间戳')
    stream = probe['streams'][0]
    tick = Fraction(stream['time_base'])
    first = frames[0]['best_effort_timestamp']
    times = [float((f['best_effort_timestamp'] - first) * tick) for f in frames]
    rate = stream['avg_frame_rate']
    fps = float(Fraction(rate)) if rate != '0/0' else 0
    last = frames[-1].get('duration') or frames[-1].get('pkt_duration')
    if stream.get('duration_ts'):
        end = float(stream['duration_ts'] * tick)
    elif last or fps:
        end = times[-1] + (float(last * tick) if last else 1 / fps)
    else:
        raise ValueError('无法确定成片的末帧时长')
    if any(a >= b for a, b in zip(times, times[1:] + [end])):
        raise ValueError('成片时间戳不递增或末帧时长无效')
    return stream, fps or len(times) / end, times + [end]


def _video(source, tmp, package):
    gif = source.suffix.lower() == '.gif'
    # FFmpeg 默认将 10 ms 的 GIF 帧延长到 100 ms。探测和解码必须采用同一选项。
    inputs = ['-min_delay', '0'] if gif else []
    stream, fps, times = _video_timing(source, inputs)
    if stream.get('tags', {}).get('alpha_mode') == '1' and stream['codec_name'] in ('vp8', 'vp9'):
        decoder = {'vp8': 'libvpx', 'vp9': 'libvpx-vp9'}[stream['codec_name']]
        inputs += ['-c:v', decoder]
    subprocess.run(['ffmpeg', '-nostdin', '-v', 'error', '-xerror', *inputs, '-i', source,
                    '-map', '0:v:0', '-fps_mode', 'passthrough', '-pix_fmt', 'rgba',
                    'frame-%06d.png'], cwd=tmp, check=True)
    if sum(1 for _ in tmp.glob('frame-*.png')) != len(times) - 1:
        raise ValueError('实际解码帧数与成片时间戳不符')
    frames = []
    for index, (start, stop) in enumerate(zip(times, times[1:]), 1):
        path = tmp / f'frame-{index:06d}.png'
        with Image.open(path) as image:
            if index == 1:
                width, height = image.size
            elif image.size != (width, height):
                raise ValueError('视频中途改变了画幅')
        package.write(path, 'images/' + path.name)
        frames.append(dict(name=path.stem, time=start, duration=stop - start))
    return dict(width=width, height=height, fps=len(frames) / times[-1] if gif else fps,
                frames=frames, source='gif' if gif else 'video')


def _sequence(source, package):
    with ZipFile(source) as archive:
        info = json.loads(archive.read('frames.json'))
        size = info['width'], info['height']
        if not info['frames'] or len(archive.namelist()) != len(set(archive.namelist())):
            raise ValueError('PNG 序列为空或含同名文件')
        start = info['frames'][0]['time']
        elapsed = 0
        frames = []
        for index, frame in enumerate(info['frames'], 1):
            name = f'frame-{index:06d}.png'
            if frame['name'] != name or not math.isclose(frame['time'] - start, elapsed, abs_tol=1e-9):
                raise ValueError(f'PNG 序列第 {index} 帧的文件名或时间轴不连续')
            with archive.open(name) as file, Image.open(file, formats=['PNG']) as image:
                if image.size != size:
                    raise ValueError(f'{name} 的尺寸与 frames.json 不符')
                image.verify()
            with archive.open(name) as file, package.open('images/' + name, 'w') as dest:
                shutil.copyfileobj(file, dest)
            frames.append(dict(time=frame['time'] - start, duration=frame['duration'], name=Path(name).stem))
            elapsed += frame['duration']
    return dict(width=size[0], height=size[1], fps=info['fps'], frames=frames, source='png-sequence')


def export_finished(source, output):
    source = Path(source).resolve(strict=True)
    output = Path(output).resolve()
    if source.suffix.lower() not in FINISHED_FORMATS:
        raise ValueError('成片输入支持 MP4、WebM、GIF 或 Studio PNG 序列 ZIP')
    if output.exists():
        raise FileExistsError(f'输出已存在，请另选文件名：{output}')
    output.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(dir=output.parent) as work:
        tmp = Path(work)
        stage = tmp / 'package.zip'
        with ZipFile(stage, 'x') as package:
            data = _sequence(source, package) if source.suffix.lower() == '.zip' else _video(source, tmp, package)
            writer = Path(__file__).with_name('spine-package.mjs')
            raw = subprocess.check_output(['node', writer], input=json.dumps(data, allow_nan=False).encode())
            for name, content in json.loads(raw).items():
                package.writestr(name, content)
        if os.name == 'nt':
            os.rename(stage, output)
        else:
            os.link(stage, output)
    with output.open('rb') as stream:
        checksum = hashlib.file_digest(stream, 'sha256').hexdigest()
    return {'file':str(output), 'format':'spine-frames', 'frames':len(data['frames']),
            'bytes':output.stat().st_size, 'outputSha256':checksum, 'audio':False}


def choose():
    from tkinter import Tk, filedialog, messagebox
    window = Tk()
    window.withdraw()
    try:
        source = filedialog.askopenfilename(title='选择成片或 Studio PNG 序列',
                                            filetypes=[('动画', ' '.join('*' + ext for ext in sorted(FINISHED_FORMATS)))])
        if not source:
            return
        path = Path(source)
        output = filedialog.asksaveasfilename(title='保存 Spine 逐帧动画包，请使用新文件名',
                                             initialdir=path.parent, initialfile=path.name + '.spine-frames.zip',
                                             defaultextension='.zip', confirmoverwrite=False)
        if output:
            result = export_finished(source, output)
            messagebox.showinfo('Spine 4.2', f"已保存 {result['frames']} 帧。解压后导入 skeleton.json。\n{output}")
    finally:
        window.destroy()


if __name__ == '__main__':
    import sys
    try:
        if len(sys.argv) == 1:
            choose()
        for source in sys.argv[1:]:
            print(export_finished(source, source + '.spine-frames.zip')['file'])
    except Exception as exc:
        sys.exit(f'转换失败，{exc}')
