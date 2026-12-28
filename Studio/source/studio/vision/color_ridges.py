"""Recover thin visible colour marks on a flat RGB drawing, without source-object identities."""
from dataclasses import dataclass
import cv2
import numpy as np

from hair_links import TANGENT_SPAN
from hair_traces import Fragment, pixel_paths

# Lengths are analysis pixels. Each direction samples two sides of the SAME mark.
OFFSETS = ((1, 0), (1, 1), (0, 1), (-1, 1), (2, 0), (2, 1), (1, 2),
           (0, 2), (-1, 2), (-2, 1), (3, 0), (3, 2), (2, 3), (0, 3),
           (-2, 3), (-3, 2), (5, 0), (5, 2), (3, 4), (0, 5), (-3, 4), (-5, 2))
MIN_RGB_CHANGE = 6
MIN_TRACE_LENGTH = 8
MAX_END_COLOR_DISTANCE = 50.


@dataclass
class PaintedTrace(Fragment):
    polarity: int


def trace_pixels(points):
    """Sample the segments of one visible polyline at roughly one pixel intervals."""
    samples = []
    for a, b in zip(points, points[1:]):
        count = max(1, int(np.ceil(np.linalg.norm(np.subtract(a, b)))))
        samples.extend(np.linspace(a, b, count, endpoint=False))
    return np.rint(samples).astype(int).reshape(-1, 2)


def matching_paint(a, i, b, j):
    if a.polarity != b.polarity:
        return None
    delta = float(np.linalg.norm(a.colors[i] - b.colors[j]))
    return delta / MAX_END_COLOR_DISTANCE if delta <= MAX_END_COLOR_DISTANCE else None


def tip_paint(rgb, points, polarity):
    section = points[:min(11, len(points))]
    u = section[-1] - section[0]
    n = np.rint(np.array([-u[1], u[0]]) / max(1., np.linalg.norm(u))).astype(int)
    samples = np.stack([rgb[(section[:, 1] + s*n[1]).clip(0, rgb.shape[0]-1),
                            (section[:, 0] + s*n[0]).clip(0, rgb.shape[1]-1)] for s in (-1, 0, 1)])
    intensity = samples.astype(np.int16).sum(axis=2)
    index = intensity.argmin(0) if polarity == 0 else intensity.argmax(0)
    return np.median(samples[index, np.arange(len(section))], axis=0)


def marks(rgb):
    """A two-sided contrast peak can be lighter, darker, or a different hue from both sides."""
    h, w = rgb.shape[:2]
    pad = max(max(abs(x), abs(y)) for x, y in OFFSETS)
    image = np.pad(rgb.astype(np.int16), ((pad, pad), (pad, pad), (0, 0)), mode='edge')
    center = image[pad:pad+h, pad:pad+w]
    dark = np.zeros((h, w), bool)
    light = np.zeros_like(dark)
    for x, y in OFFSETS:
        left = image[pad-y:pad-y+h, pad-x:pad-x+w] - center
        right = image[pad+y:pad+y+h, pad+x:pad+x+w] - center
        # An ink line may sit exactly on a paint boundary. Either side can have a different
        # flat colour. An antialiased monotone step has no two-sided maximum in any channel.
        dark |= np.max(np.minimum(left, right), axis=2) >= MIN_RGB_CHANGE
        light |= np.min(np.maximum(left, right), axis=2) <= -MIN_RGB_CHANGE
    return dark, light


def thin(binary):
    """Topology-preserving two-subiteration thinning (Zhang–Suen); preserve open and branch ends."""
    mask = np.pad(np.uint8(binary), 1)
    center = mask[1:-1, 1:-1]
    neighbors = (mask[:-2, 1:-1], mask[:-2, 2:], mask[1:-1, 2:], mask[2:, 2:],
                 mask[2:, 1:-1], mask[2:, :-2], mask[1:-1, :-2], mask[:-2, :-2])
    n, _, e, _, s, _, w, _ = neighbors
    while True:
        changed = False
        for pass_two in (False, True):
            count = sum(neighbors)
            starts = sum((before == 0) & (after != 0) for before, after in zip(neighbors, neighbors[1:] + neighbors[:1]))
            keep_crossing = (n*e*w | n*s*w) if pass_two else (n*e*s | e*s*w)
            remove = (center != 0) & (count >= 2) & (count <= 6) & (starts == 1) & (keep_crossing == 0)
            if remove.any():
                center[remove] = 0
                changed = True
        if not changed:
            return center.astype(bool)


def trace_at_front(rgb, marked, mask):
    """Cut on this foreground's visible boundary. Other proposed fronts cannot change these endpoints."""
    x, y, width, height = cv2.boundingRect(np.uint8(mask))
    if not width:
        return []
    # Only search for runs that can supply a tangent at this boundary; the crop itself is never an open end.
    pad = int(4 * TANGENT_SPAN)
    x0, y0 = max(0, x-pad), max(0, y-pad)
    x1, y1 = min(rgb.shape[1], x+width+pad), min(rgb.shape[0], y+height+pad)
    tile = np.s_[y0:y1, x0:x1]
    # Leave room for the antialiased outline, which belongs to the front and can join several rear strokes.
    exclude = cv2.dilate(np.uint8(mask[tile]), np.ones((5, 5), np.uint8)).astype(bool)
    paths = []
    regions = (pixel_paths(thin(polarity[tile] & ~exclude)) for polarity in marked)
    for polarity, (coords, ends) in ((i, row) for i, rows in enumerate(regions) for row in rows):
        if len(coords) < MIN_TRACE_LENGTH:
            continue
        points = coords + [x0, y0]
        flags = tuple(open_end and x0 < px < x1-1 and y0 < py < y1-1
                      for open_end, (px, py) in zip(ends, (points[0], points[-1])))
        if not any(flags):
            continue
        colors = [tip_paint(rgb, chunk, polarity) for chunk in (points, points[::-1])]
        paths.append(PaintedTrace(points.astype(np.float32), flags, np.array(colors), polarity))
    return paths
