"""逐帧采样 Studio 分场，直接保存无损 ZIP 或使用本地 FFmpeg 编码影片。"""
import argparse
import base64
from fractions import Fraction
from io import BytesIO
import json
from pathlib import Path
import shutil
import subprocess
import tempfile
import wave

from observe import CHROME_FLAGS, HERE, browser_for, sync_playwright
from scene_archive import archive_origin, frame_pages, output_path, publish, write_archive
from scene_frames import FrameSequence


PRESETS = {
    '.webm': ['-c:v', 'libvpx-vp9', '-pix_fmt', 'yuva420p', '-auto-alt-ref', '0',
              '-row-mt', '1', '-threads', '4', '-cpu-used', '3', '-b:v', '0', '-crf', '16',
              '-c:a', 'libopus', '-b:a', '192k'],
    '.mov': ['-c:v', 'prores_ks', '-profile:v', '4444', '-pix_fmt', 'yuva444p10le',
             '-alpha_bits', '16', '-c:a', 'pcm_s16le'],
    '.mp4': ['-c:v', 'libx264', '-crf', '16', '-preset', 'fast', '-pix_fmt', 'yuv420p',
             '-c:a', 'aac', '-b:a', '192k', '-movflags', '+faststart'],
}

READ_BLOB = """async source=>{
  const blob=await source;
  const reader=new FileReader();
  return new Promise((done,fail)=>{
    reader.onload=()=>done(reader.result.split(',')[1]);reader.onerror=()=>fail(reader.error);
    reader.readAsDataURL(blob);
  });
}"""
FRAME = f'args=>({READ_BLOB})(sceneDesk.png(...args))'
WAVE = f'args=>({READ_BLOB})(sceneDesk.wav(...args))'
MIX_SECONDS = 8


def write_audio(page, path, fps, start, end, audio):
    block = max(1, int(fps * MIX_SECONDS))
    with wave.open(str(path), 'wb') as output:
        count = audio['end'] - audio['start']
        output.setparams((2, 2, audio['rate'], count, 'NONE', 'not compressed'))
        for first in range(start, end, block):
            encoded = page.evaluate(WAVE, [first, min(first + block, end)])
            with wave.open(BytesIO(base64.b64decode(encoded, validate=True))) as source:
                if source.getparams()[:3] != output.getparams()[:3]:
                    raise ValueError(f'第 {first} 帧起混音格式不一致')
                output.writeframesraw(source.readframes(source.getnframes()))
        if output.tell() != count:
            raise ValueError('实际混音长度偏离绝对采样区间')


def frame_source(page, transparent, opaque, supersample, sequence):
    def raster(frame):
        encoded = page.evaluate(FRAME, [frame, transparent, opaque, supersample])
        return base64.b64decode(encoded, validate=True)

    if sequence:
        return lambda frame: sequence.fetch(frame, raster)
    return raster


def encode(png, path, audio, fps, start, end):
    ffmpeg = shutil.which('ffmpeg')
    if not ffmpeg:
        raise FileNotFoundError('需要 PATH 中的 FFmpeg。分场工作台也可以直接保存 PNG 序列和 WAV。')
    cmd = [ffmpeg, '-nostdin', '-v', 'error', '-f', 'image2pipe', '-framerate', str(Fraction(fps).limit_denominator(1_000_000)),
           '-c:v', 'png', '-i', 'pipe:0', '-i', str(audio), '-map', '0:v:0', '-map', '1:a:0',
           *PRESETS[path.suffix], str(path)]

    with subprocess.Popen(cmd, stdin=subprocess.PIPE) as process:
        try:
            for frame in range(start, end):
                process.stdin.write(png(frame))
            process.stdin.close()
        except BaseException:
            process.kill()
            raise
        if process.wait():
            raise RuntimeError('视频编码失败，请检查 FFmpeg 编码器和输出目录剩余空间')


def open_scene_page(browser, html):
    page = browser.new_page(viewport={'width': 1280, 'height': 800})
    page.route('http://**/*', lambda route: route.abort())
    page.route('https://**/*', lambda route: route.abort())
    page.goto(html.as_uri() + '?scene-export')
    page.wait_for_function('!!window.sceneDesk || !!window.sceneError')
    if message := page.evaluate('window.sceneError'):
        raise ValueError(message)
    return page


def render(source, dest, start=0, end=None, keep_background=False, supersample=1, frames_dir=None):
    source, dest = Path(source).resolve(strict=True), Path(dest)
    suffix = dest.suffix.lower()
    if suffix != '.zip' and suffix not in PRESETS:
        raise ValueError('请使用 .zip、.webm、.mov 或 .mp4')
    dest = output_path(dest)
    if frames_dir is not None:
        cache = Path(frames_dir).resolve()
        if cache.is_relative_to(dest) or cache.exists() and not cache.is_dir():
            raise ValueError('PNG 序列目录不能占用文件路径')
    dest.parent.mkdir(parents=True, exist_ok=True)
    transparent = suffix != '.mp4' and not keep_background
    with tempfile.TemporaryDirectory(dir=dest.parent) as tmp:
        folder = Path(tmp)
        html, audio, result = folder / 'scene.html', folder / 'mix.wav', folder / ('movie'+suffix)
        subprocess.run(['node', HERE / 'cli.mjs', 'scene', source, html], check=True, stdout=subprocess.DEVNULL)
        with sync_playwright() as api, browser_for(api) as browser:
            page = open_scene_page(browser, html)
            info = page.evaluate('sceneDesk.info()')
            end = info['frames'] if end is None else end
            if not 0 <= start < end <= info['frames']:
                raise ValueError('请使用影片内的半开帧区间')
            if suffix == '.mp4' and (info['width'] % 2 or info['height'] % 2):
                raise ValueError('H.264 的 4:2:0 输出需要偶数宽高，请调整影片画幅')
            if suffix == '.zip':
                package = page.evaluate('args=>sceneDesk.archive(...args)', [start, end, transparent, supersample])
                info['audio'] = package['manifest']['audio']
                info['captionFiles'] = list(package['subtitles'])
            else:
                info['audio'] = page.evaluate('args=>sceneDesk.audioRange(...args)', [start, end])
            write_audio(page, audio, info['fps'], start, end, info['audio'])
            sequence = None
            if frames_dir is not None:
                sequence = FrameSequence(frames_dir, html, browser.version, CHROME_FLAGS,
                                         size=(info['width'], info['height']), transparent=transparent,
                                         opaque=suffix == '.mp4', supersample=supersample)
            png = frame_source(page, transparent, suffix == '.mp4', supersample, sequence)
            if suffix == '.zip':
                origin = archive_origin(html, browser.version, CHROME_FLAGS, package['manifest'])
                write_archive(frame_pages(page, start, end), result, audio, package, png, origin)
            else:
                encode(png, result, audio, info['fps'], start, end)
            if sequence:
                info['frameSequence'] = sequence.report()
        return {**info, 'frames': end-start, 'start': start, 'end': end, 'transparent': transparent,
                'supersample': supersample, **publish(result, dest)}


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('project', type=Path)
    parser.add_argument('output', type=Path, help='ZIP 逐帧无损包，或 MP4、WebM、MOV 影片')
    parser.add_argument('--start', type=int)
    parser.add_argument('--end', type=int)
    parser.add_argument('--keep-background', action='store_true')
    parser.add_argument('--supersample', type=int, choices=(1,2,4))
    parser.add_argument('--frames-dir', type=Path, help='保留 PNG 序列，再次运行时复用画幅、采样和来源一致的完整帧')
    parser.add_argument('--splice', nargs='+', type=Path, metavar='文件',
                        help='旧工程 旧整片.zip 补片.zip [补片2.zip …]，按新工程接回并另存完整 ZIP')
    args = parser.parse_args()
    if args.splice:
        from zipfile import BadZipFile
        from scene_splice import splice
        if len(args.splice) < 3 or args.keep_background or any(a is not None for a in
                (args.start, args.end, args.supersample, args.frames_dir)):
            parser.error('--splice 需要旧工程、原完整包、至少一个补包，不能再加导片选项')
        try:
            result = splice(args.project, args.output, *args.splice)
        except (OSError, ValueError, BadZipFile, wave.Error) as error:
            parser.exit(2, f'接回失败，{error}\n')
    else:
        result = render(args.project, args.output, args.start or 0, args.end, args.keep_background,
                        args.supersample or 1, args.frames_dir)
    print(json.dumps(result, ensure_ascii=False))
