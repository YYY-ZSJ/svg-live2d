"""在相同工程的两个冻结 SDK 上按 A、B、B、A 顺序重放同一段输入。"""
import argparse
from hashlib import sha256
import json
from pathlib import Path

from benchmark_batch import measure_sdk, sync_playwright, FPS, SIZE


def compare(args):
    files = {label:folder/'index.html' for label,folder in zip('AB',args.sdks)}
    report = dict(size=SIZE, fps=FPS, fixedHz=args.hz, frames=args.frames, workers=args.workers,
                  forceLoop=not args.authored, samples=[], errors=[])
    args.output.parent.mkdir(parents=True,exist_ok=True)
    with sync_playwright() as api:
        for label in 'ABBA':
            html = files[label]
            result, meta = measure_sdk(api, html, args.count, args.frames/args.hz, profile=True, workers=args.workers,
                                       fixed_hz=args.hz, loop=not args.authored, software=args.software)
            result.update(version=label, sdkSHA256=sha256(html.read_bytes()).hexdigest())
            report['samples'].append(result)
            ref = report['samples'][0]
            if report.setdefault('environment',meta)!=meta or ref['adapter']!=result['adapter']:
                report['errors'].append('工程、浏览器或图形适配器不同')
            if result['playback']!=ref['playback'] or result['frames']!=args.frames:
                report['errors'].append('固定输入的姿态、骨矩阵、事件或主轴时间不一致')
            if any(result[key] for key in ('glErrors','remainingNodes','maxMatrixDifference','maxPoseDifference')):
                report['errors'].append('独立重放、WebGL 或释放检查失败')
            if not args.authored and result['playback']['minDistinctPlayheads']!=args.count:
                report['errors'].append('循环中的角色主轴发生重合')
            args.output.write_text(json.dumps(report,indent=2,ensure_ascii=False)+'\n',encoding='utf8')
            print(label,round(result['meanFps'],2),'fps, P95',round(result['p95Ms'],2),'ms,',
                  result['delays']['count'],'late,',result['textureBytes'],'texture bytes',flush=True)
            if report['errors']:
                raise ValueError('，'.join(report['errors']))


if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('sdks',nargs=2,type=Path,help='按 A、B 顺序提供两个含 index.html 的本地 SDK 目录')
    parser.add_argument('output',type=Path)
    parser.add_argument('--count',type=int,default=30)
    parser.add_argument('--frames',type=int,default=480)
    parser.add_argument('--hz',type=int,default=60,help='每步推进 1/hz 秒，显示间隔仍以墙钟测量')
    parser.add_argument('--workers',type=int,default=0)
    parser.add_argument('--authored',action='store_true',help='遵循工程的循环设置，默认强制持续循环')
    parser.add_argument('--software',action='store_true')
    args=parser.parse_args()
    if min(args.count,args.frames,args.hz)<=0 or args.workers<0:
        parser.error('数量、帧数和输入频率须为正数，线程数不可为负')
    compare(args)
