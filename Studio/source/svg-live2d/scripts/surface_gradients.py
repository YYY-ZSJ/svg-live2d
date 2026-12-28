"""从稀疏的截面色标重建连续光照。纹理里的色标仅描述光照，边线另由路径承担。"""
from xml.etree import ElementTree as ET
import cv2
import numpy as np


def number(value):
    return f'{value:.4f}'.rstrip('0').rstrip('.') or '0'


def hexcolor(rgb):
    return '#%02x%02x%02x' % tuple(np.clip(np.rint(rgb), 0, 255).astype('uint8'))


def profile_knots(points, values, tolerance):
    last = len(points)-1
    keep = {0, last}
    queue = [(0, last)]
    while queue:
        left, right = queue.pop()
        if right-left < 2:
            continue
        t = (points[left+1:right]-points[left]) / (points[right]-points[left])
        chord = values[left] + t[:, None] * (values[right]-values[left])
        error = np.abs(chord-values[left+1:right]).max(axis=1)
        if error.max() > tolerance:
            mid = left+1+int(error.argmax())
            keep.add(mid)
            queue.extend(((left, mid), (mid, right)))
    return sorted(keep)


def crossfade(defs, key, height):
    name = f'{key}__fade_{height}'
    if defs.find(f"mask[@id='{name}']") is None:
        grad = ET.SubElement(defs, 'linearGradient', id=name+'_alpha', x1='0', x2='0',
                             y1=number(.5/(height+1)), y2=number((height+.5)/(height+1)))
        ET.SubElement(grad, 'stop', offset='0', **{'stop-color':'#fff', 'stop-opacity':'0'})
        ET.SubElement(grad, 'stop', offset='1', **{'stop-color':'#fff'})
        mask = ET.SubElement(defs, 'mask', id=name, x='0', y='0', width='1', height='1',
                             maskUnits='objectBoundingBox', maskContentUnits='objectBoundingBox',
                             **{'mask-type':'alpha'})
        ET.SubElement(mask, 'rect', width='1', height='1', fill=f'url(#{name}_alpha)')
    return f'url(#{name})'


def gradient_row(defs, row_id, xs, samples, active, width, tolerance):
    if active.any():
        samples = np.column_stack([np.interp(xs, xs[active], channel[active]) for channel in samples.T])
    else:
        samples = np.zeros_like(samples)
    knots = profile_knots(xs, samples, tolerance)
    positions, colors = xs[knots], samples[knots]
    if np.ptp(colors, axis=0).max() < 2:
        average = np.rint(np.mean(colors, axis=0))
        return hexcolor(average), np.broadcast_to(average, (width, 3))
    gradient = ET.SubElement(defs, 'linearGradient', id=row_id, gradientUnits='userSpaceOnUse',
                             x1='.5', y1='0', x2=number(width-.5), y2='0')
    for x, rgb in zip(positions, colors):
        ET.SubElement(gradient, 'stop', offset=number(x/(width-1)), **{'stop-color':hexcolor(rgb)})
    predicted = np.column_stack([np.interp(np.arange(width), positions, channel) for channel in colors.T])
    return f'url(#{row_id})', predicted


def light_field(defs, key, field, area, origin, spacing, sigma, tolerance):
    """将行间颜色和对应的数值预测一同返回，供下一步提取明暗误差。"""
    h, w = area.shape
    soft = cv2.GaussianBlur(field, (0, 0), sigma)
    xs = np.unique(np.r_[np.arange(0, w, spacing), w-1])
    ys = np.unique(np.r_[np.arange(0, h, spacing), h-1])
    margin = spacing*3+1
    used = cv2.dilate(area.astype('uint8'), np.ones((margin, margin), 'uint8'))
    name = key+'__wash'
    paint = ET.SubElement(defs, 'pattern', id=name, x=str(origin[0]), y=str(origin[1]),
                          width=str(w), height=str(h), patternUnits='userSpaceOnUse',
                          viewBox=f'0 0 {w} {h}', preserveAspectRatio='none', stroke='none')
    # 动画引擎会复制 pattern；行渐变放在公共 defs，使副本可以引用同一份定义。
    rows = [gradient_row(defs, f'{name}_{i}', xs, soft[y, xs], used[y, xs] != 0, w, tolerance)
            for i, y in enumerate(ys)]
    prediction = np.empty_like(field)
    for i, (y, y2) in enumerate(zip(ys, ys[1:])):
        height = int(y2-y)
        rect = {'x':'0', 'y':str(y), 'width':str(w), 'height':str(height+1), 'shape-rendering':'crispEdges'}
        ET.SubElement(paint, 'rect', fill=rows[i][0], **rect)
        ET.SubElement(paint, 'rect', fill=rows[i+1][0], mask=crossfade(defs, key, height), **rect)
        t = np.arange(height)[:, None, None]/height
        prediction[y:y2] = rows[i][1]*(1-t) + rows[i+1][1]*t
    ET.SubElement(paint, 'rect', x='0', y=str(h-1), width=str(w), height='1', fill=rows[-1][0])
    prediction[-1] = rows[-1][1]
    return f'url(#{name})', prediction
