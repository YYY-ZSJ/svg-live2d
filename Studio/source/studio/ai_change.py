"""Measure two rendered takes on the requested output frames, in the same crop."""
from PIL import ImageChops

THRESHOLD = 4


def change_mask(a, b):
    if a.mode == 'RGBA':
        a, b = a.convert('RGBa'), b.convert('RGBa')
    delta, *other = ImageChops.difference(a, b).split()
    for band in other:
        delta = ImageChops.lighter(delta, band)
    return delta.point(lambda p: 255 if p >= THRESHOLD else 0)


def measure(readers, t):
    mask = change_mask(*(reader(t) for reader in readers))
    result = dict(pixels=mask.histogram()[255])
    if box := mask.getbbox():
        x, y, right, bottom = box
        result['box'] = [x, y, right-x, bottom-y]
    return result


def finding(groups, row, code, limit):
    t = row['time']
    change = row['change']
    error = abs(change['pixels'] - limit)
    row['issues'].append(dict(code=code, id='change', unit='px', error=error, limit=limit, **change))
    group = groups.setdefault(code, dict(code=code, id='change', firstTime=t, peakTime=t,
                                         peakError=error, unit='px', sampleCount=0))
    group['sampleCount'] += 1
    if error > group['peakError']:
        group.update(peakTime=t, peakError=error)


def inspect_changes(data, plan, readers, size):
    first, last = plan['frames']
    start, end = plan.get('only', plan['frames'])
    rows = {row['time']: row for row in data['frames']}
    groups = {}
    info = dict(range=plan['frames'], fps=plan['fps'], size=size, threshold=THRESHOLD,
                expected=last-first+1, checked=0)
    for key in ('only', 'minPeak', 'maxPixels', 'maxOutside'):
        if key in plan and (key != 'maxOutside' or 'only' in plan):
            info[key] = plan[key]
    for number in range(first, last+1):
        t = number / plan['fps']
        row = rows[t]
        inside = start <= number <= end
        change = row['change'] = dict(frame=number, inside=inside)
        if any(item['code'] == 'evaluation-failed' for item in row['issues']):
            change['failed'] = True
            continue
        change.update(measure(readers, t))
        info['checked'] += 1
        peak = 'peak' if inside else 'outside'
        if peak not in info or info[peak]['pixels'] < change['pixels']:
            info[peak] = dict(time=t, **change)
        limit = plan.get('maxPixels') if inside else plan['maxOutside']
        if limit is not None and change['pixels'] > limit:
            finding(groups, row, 'change-excess' if inside else 'change-spill', limit)
    if info['checked'] == info['expected'] and info['peak']['pixels'] < plan.get('minPeak', 0):
        finding(groups, rows[info['peak']['time']], 'change-missing', plan['minPeak'])
    data['change'] = info
    data['summary'].extend(groups.values())
    if groups or info['checked'] != info['expected']:
        data['passed'] = False
