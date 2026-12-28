"""Review one standalone Studio player or compare two at the same times."""
import io
import json
import math
import re
import sys
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont
from ai_change import change_mask, inspect_changes
from ai_matte import coverage, isolate_artwork, on_paper, papers
from observe import browser_for, open_page, screenshot, sync_playwright

LABEL=30


def capture(page, region, time, transparent=False):
    restore = None
    if region:
        # The temporary crossing viewport uses screen pixels. Only the artwork
        # root takes a viewBox. Keep this override local even if rendering fails.
        restore = page.evaluate_handle("""async region=>{
            const host=document.getElementById('drawing');
            const svg=host.querySelector('svg:not([data-studio-viewport-crossing])');
            const {viewClip}=await import('studio/export-frame.mjs');
            const clip=viewClip(region,host.clientWidth,host.clientHeight);
            const view=svg.getAttribute('viewBox'),aspect=svg.getAttribute('preserveAspectRatio');
            const prior=host.style.clipPath;
            svg.setAttribute('viewBox',region.join(' '));
            svg.setAttribute('preserveAspectRatio','xMidYMid meet');
            host.style.clipPath=clip;
            return ()=>{
                host.style.clipPath=prior;
                svg.setAttribute('viewBox',view);
                if(aspect===null)svg.removeAttribute('preserveAspectRatio');
                else svg.setAttribute('preserveAspectRatio',aspect);
            };
        }""", region)
    try:
        page.evaluate("""async t=>{
            if(t===null)studio.preview({});else studio.seek(t);
            await document.fonts.ready;
        }""", time)
        data=screenshot(page,transparent=transparent)
    finally:
        if restore is not None:
            restore.evaluate("fn=>fn()")
            restore.dispose()
    return Image.open(io.BytesIO(data)).convert('RGBA' if transparent else 'RGB')


def difference(a, b):
    return change_mask(a, b).histogram()[255]


def proof_tile(sheet, draw, x, y, size, heading, color, pic):
    w,h=size
    font=ImageFont.load_default(size=15)
    needed=draw.textlength(heading,font=font)
    if needed>w-4:
        font=ImageFont.load_default(size=max(8,int(15*(w-4)/needed)))
    draw.text((x+2,y+4),heading,font=font,fill=color)
    y+=LABEL
    if pic is not None:
        sheet.paste(pic,(x,y))
    else:
        draw.rectangle((x,y,x+w-1,y+h-1), fill="#3b2329", outline="#ff877d")
        draw.text((x+w/2,y+h/2),'FAILED',font=font,fill="#ff877d",anchor="mm")


def proof_size(region, large=False):
    scale = min(420 / region[2], 390 / region[3])
    if large:
        scale *= 2
    return [max(120, round(n * scale)) for n in region[2:]]


class StageFrameError(RuntimeError):
    """Short frame diagnostic for the CLI without a browser or Python stack."""


def stage_reader(render, version):
    def read(time):
        try:
            return render(time)
        except Exception as error:
            when = '静态姿态' if time is None else f'第 {time} 秒'
            lines = str(error).removeprefix('Page.evaluate: ').removeprefix('Error: ').splitlines()
            # Stop before a local path or source fragment even on the first line.
            head = re.split(r'file:|[a-z]:[\\/]|[\\/<>{};`]|=>', lines[0], maxsplit=1, flags=re.I)[0] if lines else ''
            reason = head.strip()[:120] or '校样页未能返回画面'
            raise StageFrameError(f'{version}{when}，{reason}') from None
    return read


def source_readers(browser, folder, region, paired, matte, stage, size, crop):
    names = ('before', 'after') if paired else ('before',)
    pages = [open_page(browser, folder/(name+'.html'), size, offline=True) for name in names]
    if stage:
        from ai_stage import visual_reader
        source = Path(stage).read_text(encoding='utf-8-sig')
        versions = ('原版','修订版') if paired else ('当前版',)
        return [stage_reader(visual_reader(browser, page, source, region, size), version)
                for page,version in zip(pages,versions)]
    if matte:
        for page in pages:
            isolate_artwork(page)
    return [lambda t, p=p: capture(p, region if crop else None, t, bool(matte)) for p in pages]


def make_sheet(browser, folder, times, region, paired=True, failed=(), matte=None, stage=None, *, compare_alpha=False, crop=True):
    w, h = proof_size(region, not paired and len(times) == 1)
    gap = 8
    columns = 3 if len(times) in (5, 6) else min(len(times), 4)
    rows = (len(times)+columns-1)//columns
    if stage and not matte:
        matte='dark'
    # An audited pair is measured before compositing. Keep the default white
    # sheet and labels even when a white-on-white change affects only alpha.
    background = matte or ('white' if compare_alpha else None)
    modes=papers(background,(w,h)) if background else [('',None)]
    strip = len(modes)*(2 if paired else 1)*(h+LABEL+gap)
    sheet = Image.new("RGB", ((w+gap)*columns+gap, strip*rows+gap), "#142234")
    draw = ImageDraw.Draw(sheet)
    changes,alpha = [],[]
    readers = source_readers(browser, folder, region, paired, background, stage, (w,h), crop)
    for i, t in enumerate(times):
        # Do not capture stale pixels from the preceding pose if a frame fails.
        active=readers[:-1] if t in failed else readers
        images=[reader(t) for reader in active]
        if t in failed:
            images.append(None)
        if matte:
            alpha.append(coverage(images))
        if paired:
            changes.append(difference(*images) if images[-1] is not None else None)
        x, y = (w+gap)*(i % columns)+gap, strip*(i//columns)+gap
        tag = 'POSE' if t is None else f'{t:g} s'
        for name,paper in modes:
            for j,pic in enumerate(images):
                title,color=('AFTER','#5ce3c0') if j else ('BEFORE','#cfdae9')
                heading='   '.join(filter(None,[title if paired else '',tag,name if matte else '']))
                output=on_paper(pic,paper) if background and pic is not None else pic
                proof_tile(sheet,draw,x,y,(w,h),heading,color,output)
                y+=h+LABEL+gap
    sheet.save(folder/'sheet.png')
    result = dict(times=times, pixelsPerFrame=w*h)
    if stage:
        result['stage'] = Path(stage).name
    if matte:
        result.update(matte=matte,alpha=alpha)
    if failed:
        result['failedTimes'] = [t for t in times if t in failed]
    if paired:
        peak = max((n for n in changes if n), default=0)
        result.update(changedPixels=changes, peakAt=times[changes.index(peak)] if peak else None)
    return result


def same_observation(a, b):
    # A pose key and the fps grid can straddle the same instant by one float.
    # Keep both sides when the watch or an issue changed, e.g. at a hard cut.
    return ('watch' in a and math.nextafter(a['time'], b['time']) == b['time']
            and a['watch'] == b.get('watch') and a['issues'] == b['issues'])


def watch_time(item):
    lid = item.get('lid', {})
    for source, key in ((item,'lossTime'), (lid,'coverageTime'), (lid,'scaleTime'), (item,'time')):
        if source.get(key) is not None:
            return source[key]


def preview_times(report, fallback):
    frames = report['frames']
    watch = report.get('watch',{}).get('items',[])
    change = report.get('change', {})
    if (watch or change) and report['passed']:
        focus = [change[k]['time'] for k in ('peak','outside') if k in change]
        focus.extend(watch_time(item) for item in watch)
        moments = list(dict.fromkeys(t for t in focus if t is not None))
        return sorted(set(moments[:6] + [frames[0]['time'], frames[-1]['time']]))
    if report['passed'] and fallback != [None]:
        return fallback
    if change and all(issue['id']=='change' and issue['code'].startswith('change-')
                      for issue in report['summary']):
        frames = [row for row in frames if 'change' in row]
    times = [row['time'] for row in frames]
    if report['passed']:
        return sorted({times[round((len(times)-1)*n/4)] for n in range(5)})
    indices = {t: i for i,t in enumerate(times)}
    choices = []
    for issue in report['summary'][:3]:
        for t in (issue['firstTime'], issue['peakTime']):
            if t not in choices:
                choices.append(t)
    for t in choices.copy():
        i = indices[t]
        for step in (-1, 1):
            j = i + step
            if 0 <= j < len(times) and same_observation(frames[i], frames[j]):
                j += step
            if 0 <= j < len(times) and times[j] not in choices:
                choices.append(times[j])
    return sorted(choices[:8])


def diagnosis(report):
    first = []
    for issue in report['summary'][:3]:
        item = dict(issue)
        row = next(f for f in report['frames'] if f['time']==issue['peakTime'])
        details = next(v for v in row['issues'] if (v['code'],v['id'])==(issue['code'],issue['id']))
        if details.get('reason'):
            item['reason'] = details['reason'][:150]
        if details.get('changedBy'):
            item['changedBy'] = details['changedBy'][:4]
        first.append(item)
    result = dict(passed=report['passed'], frames=len(report['frames']), groups=len(report['summary']),
                  findings=sum(len(f['issues']) for f in report['frames']), first=first)
    if 'change' in report:
        result['change'] = report['change']
    if 'watch' in report:
        rows = report['watch']['items']
        result['watch'] = dict(report['watch'],items=rows[:4])
        if len(rows)>4:
            result['watch']['total'] = len(rows)
    return result


def compare(folder, times, region, paired=True, render=True, script=None, automatic=False, report=False,
            matte=None, stage=None, comparison=None, crop=True):
    result = {}
    failed = set()
    with sync_playwright() as api:
        browser = browser_for(api, hardware=bool(stage))
        try:
            if script is not None:
                page = open_page(browser, folder/('after.html' if paired else 'before.html'), (750,650), False, offline=True)
                data = page.evaluate('s=>studio.auditMotion(s)', script)
                page.close()
                if comparison:
                    size = tuple(comparison.get('pixels', proof_size(region)))
                    readers = source_readers(browser, folder, region, True, True, stage, size, crop)
                    inspect_changes(data, comparison, readers, size)
                    if stage:
                        result['stage'] = data['change']['stage'] = Path(stage).name
                result['audit'] = diagnosis(data)
                failed = {row['time'] for row in data['frames']
                          if any(v['code']=='evaluation-failed' for v in row['issues'])}
                if report:
                    (folder/'audit.json').write_text(json.dumps(data,ensure_ascii=False), encoding='utf-8')
                if automatic and render:
                    times = preview_times(data, times)
            if render:
                result.update(make_sheet(browser, folder, times, region, paired, failed, matte, stage,
                                         compare_alpha=bool(comparison), crop=crop))
        finally:
            browser.close()
    return result


if __name__ == '__main__':
    root = Path(sys.argv[1])
    try:
        print(json.dumps(compare(root, **json.loads((root/'shots.json').read_text(encoding='utf-8')))))
    except StageFrameError as error:
        sys.exit(str(error))
