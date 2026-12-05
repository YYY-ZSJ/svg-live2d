"""Local border ownership at three-way junctions. No global class or left/right ordering."""
import cv2
import numpy as np
from models import UNKNOWN_PART

ANGLES = np.arange(72) * (2 * np.pi / 72)
CIRCLE = np.column_stack([np.cos(ANGLES), np.sin(ANGLES)])
MIN_CAP_MARGIN = .085
MAX_HALF_TURN_ERROR = .10


def junction_centers(labels):
    kernel = np.ones((3, 3), np.uint8)
    touch = np.zeros(labels.shape, np.uint8)
    for label in np.unique(labels):
        touch += cv2.dilate(np.uint8(labels == label), kernel)
    count, components, stats, centers = cv2.connectedComponentsWithStats(np.uint8(touch >= 3))
    # Extended chains of triple pixels are thin features, not a single local vertex.
    return [center for stat, center in zip(stats[1:count], centers[1:count])
            if max(stat[cv2.CC_STAT_WIDTH], stat[cv2.CC_STAT_HEIGHT]) <= 12]


def cap_at(labels, center, radius):
    xy = np.rint(center + CIRCLE * radius).astype(int)
    h, w = labels.shape
    if np.any(xy < 0) or np.any(xy >= [w, h]):
        return None
    ring = labels[xy[:, 1], xy[:, 0]]
    transitions = np.flatnonzero(ring != np.roll(ring, 1))
    if len(transitions) != 3 or len(np.unique(ring)) != 3 or UNKNOWN_PART in ring:
        return None
    counts = np.diff(np.r_[transitions, transitions[0] + len(ring)])
    order = np.argsort(-counts)
    first, second = counts[order[:2]] / len(ring)
    front = int(ring[transitions[order[0]]])
    others = sorted(int(label) for label in np.unique(ring) if label != front)
    return front, others, float(first - second), float(abs(first - .5))


def local_orders(labels, radius=None):
    if radius is None:
        radius = max(4, round(min(labels.shape) * .009))
    results = []
    for center in junction_centers(labels):
        votes = [cap_at(labels, center, r) for r in (radius, 2 * radius)]
        good = all(v is not None for v in votes)
        if good:
            a, b = votes
            good = (a[:2] == b[:2] and min(a[2], b[2]) >= MIN_CAP_MARGIN
                    and max(a[3], b[3]) <= MAX_HALF_TURN_ERROR)
        record = {"at": np.round(center, 2).tolist(), "radii": [radius, 2 * radius],
                  "status": "unresolved"}
        if good:
            record.update(status="supported", front=a[0], behind=a[1], angular_margin=round(min(a[2], b[2]), 4))
        results.append(record)
    return results

