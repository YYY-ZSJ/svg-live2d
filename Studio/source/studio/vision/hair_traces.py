"""Trace the visible luminance contours in and immediately beside the predicted hair."""
from dataclasses import dataclass

import cv2
import numpy as np


@dataclass
class Fragment:
    points: np.ndarray
    open_ends: tuple
    colors: np.ndarray


def pixel_paths(binary):
    """Walk an 8-neighbor graph; suppress diagonal shortcuts around one-pixel corners."""
    ys, xs = np.where(binary)
    width = binary.shape[1] + 2
    pixels = set(((ys + 1) * width + xs + 1).tolist())
    adjacency = {}
    for p in pixels:
        straight = [p + d for d in (-width, -1, 1, width) if p + d in pixels]
        diagonal = [p + dx + dy for dx in (-1, 1) for dy in (-width, width)
                    if p + dx + dy in pixels and p + dx not in pixels and p + dy not in pixels]
        adjacency[p] = straight + diagonal
    seen = set()
    branches = sorted(p for p, neighbors in adjacency.items() if len(neighbors) != 2)
    for start in branches + sorted(pixels):
        for nxt in adjacency[start]:
            edge = (min(start, nxt), max(start, nxt))
            if edge in seen:
                continue
            sequence = [start]
            prev, cur = start, nxt
            while edge not in seen:
                seen.add(edge)
                sequence.append(cur)
                if len(adjacency[cur]) != 2:
                    break
                a, b = adjacency[cur]
                prev, cur = cur, b if a == prev else a
                edge = (min(prev, cur), max(prev, cur))
            if len(sequence) >= 6:
                y, x = np.divmod(sequence, width)
                ends = (len(adjacency[start]) == 1, len(adjacency[sequence[-1]]) == 1)
                yield np.column_stack([x - 1, y - 1]), ends


def extract(rgb, material):
    hair = np.uint8(material == 3)
    if not hair.any():
        return []
    x, y, w, h = cv2.boundingRect(hair)
    fringe = max(4, round(min(w, h) * .025))
    x0, y0 = max(0, x - fringe), max(0, y - fringe)
    region = np.s_[y0:y+h+fringe, x0:x+w+fringe]
    local = hair[region]
    gray = cv2.cvtColor(rgb[region], cv2.COLOR_RGB2GRAY)
    smooth = cv2.GaussianBlur(gray, (3, 3), .8)
    dx = cv2.Sobel(smooth, cv2.CV_32F, 1, 0)
    dy = cv2.Sobel(smooth, cv2.CV_32F, 0, 1)
    high = np.clip(np.percentile(cv2.magnitude(dx, dy)[local > 0], 70), 22, 95)
    edges = cv2.Canny(smooth, .4 * high, high, L2gradient=True)
    distance = cv2.distanceTransform(1 - local, cv2.DIST_L2, 5)
    other = np.uint8((material[region] != 3) & (material[region] != 0))
    edges[(distance > fringe) | (cv2.dilate(other, np.ones((5, 5), np.uint8)) > 0)] = 0
    fragments = []
    for pts, ends in pixel_paths(edges):
        inside = local[pts[:, 1], pts[:, 0]]
        if len(pts) < max(7, min(w, h) * .018) or inside.sum() < max(3, len(pts) * .2):
            continue
        colors = [np.median(rgb[region][p[:, 1], p[:, 0]], axis=0)
                  for p in (pts[:6], pts[-6:])]
        fragments.append(Fragment(pts.astype(np.float32) + [x0, y0], ends, np.array(colors)))
    return fragments

