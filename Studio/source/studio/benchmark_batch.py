"""同一 SDK 输入，真实前台 rAF 间隔，独立相位，显式记录 WebGL 适配器。"""
import argparse
import ctypes
import hashlib
import json
import os
import platform
import subprocess
import tempfile
from pathlib import Path

from benchmark_instances import FLAGS, FPS, SIZE, HERE, sync_playwright

MEASURE = "async options=>{\n" + (HERE/"benchmark-batch.mjs").read_text("utf8") + "\nreturn measureBatch(options);\n}"


def delay_summary(rows, fps, *, keep_all=False):
    """Categorize missed intervals using observations only. Other processes are not timed."""
    budget=1000/fps
    groups=dict(initial=0,update=0,callback=0,between=0,mixed=0)
    worst=[]
    records=[]
    by_phase={}
    by_check={}
    with_upload=0
    streak=maximum=0
    prior=-2
    for frame,at,elapsed,update,callback,stamps,dispatch,*detail in rows:
        between=elapsed-callback
        if not frame:
            category='initial'
        elif update>budget:
            category='update'
        elif callback>budget:
            category='callback'
        elif between>budget:
            category='between'
        else:
            category='mixed'
        groups[category]+=1
        if category=='update' and detail:
            # Worker execution overlaps the barrier. Compare non-overlapping wall times only.
            phases=detail[0]['phases']
            longest=max((name for name in phases if name!='workerMaxMs'),key=phases.get)
            by_phase[longest]=by_phase.get(longest,0)+1
            with_upload+=bool(detail[0].get('eyeUploadBytes'))
        if category=='callback' and detail and detail[0].get('inspection'):
            check=detail[0]['inspection']
            longest=max(check,key=check.get)
            by_check[longest]=by_check.get(longest,0)+1
        streak=streak+1 if frame==prior+1 else 1
        prior=frame
        maximum=max(maximum,streak)
        if keep_all or len(worst)<5 or elapsed>worst[-1]['intervalMs']:
            record=dict(frame=frame,atMs=at,intervalMs=elapsed,previousUpdateMs=update,
                        previousOtherMs=callback-update,betweenMs=between,
                        rafStepMs=stamps,dispatchMs=dispatch,category=category)
            if detail:
                record['previous']=detail[0]
            if keep_all:
                records.append(record)
            worst.append(record)
            worst.sort(key=lambda entry:-entry['intervalMs'])
            del worst[5:]
    result=dict(budgetMs=budget,count=len(rows),groups=groups,maxConsecutive=maximum,worst=worst)
    if by_phase:
        result.update(updatesByLongestPhase=by_phase,updatesWithEyeUpload=with_upload)
    if by_check:
        result['callbacksByLongestCheck']=by_check
    if keep_all:
        result['records']=records
    return result


def peak_working_set(cdp):
    """Windows reports the peak per Chrome process, including the GPU utility process."""
    if os.name != "nt":
        return None
    kernel = ctypes.windll.kernel32
    kernel.OpenProcess.restype = ctypes.c_void_p
    peaks = {}
    for item in cdp.send('SystemInfo.getProcessInfo')['processInfo']:
        handle = kernel.OpenProcess(0x1000, False, item['id'])
        if not handle:
            continue
        handle = ctypes.c_void_p(handle)
        try:
            # PROCESS_MEMORY_COUNTERS has two DWORDs followed by eight SIZE_T fields.
            counters = ctypes.create_string_buffer(8 + 8 * ctypes.sizeof(ctypes.c_size_t))
            if ctypes.windll.psapi.GetProcessMemoryInfo(handle, counters, len(counters)):
                kind = item["type"]
                peak = ctypes.c_size_t.from_buffer(counters, 8).value
                peaks[kind] = max(peak, peaks.get(kind, 0))
        finally:
            kernel.CloseHandle(handle)
    return peaks


FIXTURES = dict(turn=('turn','example-turn'),banner=('banner','example-banner'),resource=('clipResources','test_clip_scene'),
                eyes=('separateEyes','test_eye_layers_scene'), trails=('trailScene','test_reference_scene'), ratio=('ratioScene','test_source_masks_scene'), warped=('warpedMask','test_source_masks_scene'),
                window=('windowScene','test_source_masks_scene'), ink=('inkWindow','test_source_masks_scene'),
                tone=('toneWindow','test_source_masks_scene'),
                sleeve=('modelingFixture', 'test_modeling_fixture'), flip=('flipArm','test_projection_scene'),
                projection=('projectionMotion','test_projection_motion'),
                shade=('shade','test_batch_projects'), flower=('flower','test_batch_projects'),
                elbow=('elbowLesson','example-elbow'), garb=('garb','example-garb'),
                river=('riverDragon','example-river'), avatar=('fox', 'example-fox'),
                game=('scout', 'example-scout'), watch=('watchScout','example-watch'), grip=('grip','example-grip'),
                step=('fixedStep','example-step'), collar=('collar','example-collar'), dial=('dial','example-dial'), slash=('slash','example-slash'), strike=('strike','example-strike'),
                cape=('cape','example-cape'), hair=('hairTest','example-pendulum'),
                face=('expressionLesson','example-expression'),veil=('veil','example-veil'), cut=('clipScene','test_clip_scene'),gate=('clipOrder','test_clip_scene'))


def build_sdk(tmp, name):
    fn, source = FIXTURES[name]
    build = "import {" + fn + "} from './" + source + ".mjs';console.log(JSON.stringify(" + fn + "()))"
    raw = subprocess.check_output(["node", "--input-type=module", "-e", build], cwd=HERE)
    model = tmp / (name + ".json")
    model.write_bytes(raw)
    subprocess.run(["node", HERE / "cli.mjs", "sdk", model, tmp / name], check=True, stdout=subprocess.DEVNULL)
    return tmp / name / "index.html", hashlib.sha256(raw).hexdigest()


def measure_sdk(api, html, count, seconds, *, software=False, stagger=True, full=True,
                workers=0, profile=False, loop=False, fixed_hz=None, playback=False):
    flags = FLAGS if software else [f for f in FLAGS if f != '--disable-gpu']
    chrome = dict(executable_path=os.environ['CHROME']) if os.getenv('CHROME') else dict(channel='chrome')
    with api.chromium.launch(**chrome, args=flags) as browser:
        cdp = browser.new_browser_cdp_session()
        gpu = cdp.send("SystemInfo.getInfo")["gpu"]
        features = {k:gpu["featureStatus"].get(k) for k in ["webgl", "gpu_compositing", "rasterization"]}
        page = browser.new_page(viewport=dict(width=SIZE[0], height=SIZE[1]), device_scale_factor=1, offline=True)
        page.goto(html.resolve().as_uri())
        page.wait_for_function("!!window.svgLive2D")
        result = page.evaluate(MEASURE, [count, seconds, FPS, stagger, full, workers, profile, loop, fixed_hz, playback])
        result["processPeakBytes"] = peak_working_set(cdp)
        result["delays"] = delay_summary(result["delays"], FPS, keep_all=profile or playback)
        raw = page.evaluate("document.getElementById('model').textContent")
        meta = dict(chrome=browser.version, flags=flags, features=features,
                    embeddedModelSHA256=hashlib.sha256(raw.encode()).hexdigest())
        return result, meta


def run(args):
    out = args.output
    out.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory() as folder, sync_playwright() as api:
        if getattr(args, 'sdk', None):
            html=args.sdk/'index.html'
            digest=None
            fixture='sdk'
        elif args.project:
            target=Path(folder)/'sdk'
            subprocess.run(["node", HERE/"cli.mjs","sdk",args.project,target],check=True,stdout=subprocess.DEVNULL)
            html=target/"index.html"
            digest=hashlib.sha256(args.project.read_bytes()).hexdigest()
            fixture='project'
        else:
            html, digest = build_sdk(Path(folder), args.fixture)
            fixture=args.fixture
        report = dict(os=platform.platform(), cpu=os.getenv("PROCESSOR_IDENTIFIER", platform.processor()),
                      size=SIZE, fps=FPS, fixture=fixture, stagger=not args.sync, fullViewport=not args.original_stage,
                      modelSHA256=digest, sdkHTML=hashlib.sha256(html.read_bytes()).hexdigest(), samples=[])
        profile = getattr(args, 'profile', False)
        playback = getattr(args, 'playback', False)
        report['verification'] = 'playback' if playback else 'periodic'
        loop = getattr(args, 'loop', False)
        fixed_hz = getattr(args, 'fixed_hz', None)
        if loop:
            report["forceLoop"] = True
        if fixed_hz:
            report["fixedHz"] = fixed_hz
        if profile:
            report["profile"] = True
        if args.workers:
            report["workers"] = args.workers
        for count in args.counts:
            result, meta = measure_sdk(api, html, count, args.seconds, software=args.software, stagger=not args.sync,
                                       full=not args.original_stage, workers=args.workers, profile=profile,
                                       loop=loop, fixed_hz=fixed_hz, playback=playback)
            report.update(meta)
            report["samples"].append(result)
            out.write_text(json.dumps(report, indent=2, ensure_ascii=False), encoding="utf8", newline="\n")
            if result.get("failure"):
                raise RuntimeError(result["failure"])
            print(count, round(result['meanFps'], 2), 'fps, P95', round(result["p95Ms"], 2), 'ms, P99',
                  round(result['p99Ms'], 2), 'ms,', result['delays']['count'], 'late,',
                  result['playback']['minDistinctPlayheads'], 'distinct playheads,', result['adapter'], flush=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("output", type=Path)
    parser.add_argument("--seconds", type=float, default=300)
    parser.add_argument("--counts", type=int, nargs="+", choices=[1, 4, 10, 30], default=[1, 10, 30])
    source = parser.add_mutually_exclusive_group()
    source.add_argument("--fixture", choices=FIXTURES, default="sleeve")
    source.add_argument("--project",type=Path)
    source.add_argument('--sdk',type=Path,help='直接测量已冻结的本地 SDK 目录')
    parser.add_argument("--workers",type=int,default=0,help="并行求值线程数，0 使用同步模式")
    parser.add_argument('--profile', action='store_true', help='统计每帧求值、传输等待、几何和提交的分段墙钟耗时')
    parser.add_argument('--loop', action='store_true', help='强制实例和独立重放循环，用于持续运动长测')
    parser.add_argument('--playback', action='store_true', help='独立播放测量，仅在计时区间外查 GL 错误，结束后逐步重放全部实例')
    parser.add_argument('--fixed-hz', type=int, help='固定输入时间步用于对照，此时 --seconds 是模拟秒数，仍实测前台帧间隔')
    parser.add_argument("--software", action='store_true')
    parser.add_argument("--sync", action='store_true')
    parser.add_argument("--original-stage", action='store_true')
    args=parser.parse_args()
    if args.fixed_hz is not None and args.fixed_hz<=0:
        parser.error('--fixed-hz 需要正整数')
    run(args)
