"""Candidate opaque flat-painted fronts; every region remains a hypothesis."""
import cv2
import numpy as np

MAX_PALETTE = 96
MAX_FRONTS = 64
MIN_FRONT_AREA = 64
COLOR_BIN = 8


def flat_fronts(rgb):
    """Rank connected flat-colour plateaus, including all edges of an outlined or holed component."""
    bins = rgb.astype(np.int32) // COLOR_BIN
    levels = 256 // COLOR_BIN
    codes = (bins[:, :, 0] * levels + bins[:, :, 1]) * levels + bins[:, :, 2]
    histogram = np.bincount(codes.ravel())
    palette = [int(i) for i in np.argsort(-histogram, kind='stable') if histogram[i] >= MIN_FRONT_AREA]
    h, w = codes.shape
    fronts = []
    for code in palette[:MAX_PALETTE]:
        n, labels, stats, _ = cv2.connectedComponentsWithStats(np.uint8(codes == code), connectivity=8)
        for label in range(1, n):
            x, y, width, height, area = map(int, stats[label])
            if area < MIN_FRONT_AREA or min(width, height) < 4:
                continue
            # A component covering the viewport corners is typically the matte; open edges cannot be measured there.
            if np.count_nonzero(labels[[0, 0, h-1, h-1], [0, w-1, 0, w-1]] == label) >= 3:
                continue
            patch = np.uint8(labels[y:y+height, x:x+width] == label)
            fronts.append({'region': [x, y, width, height], 'pixels': area, 'bin': code, 'mask': patch})
    fronts.sort(key=lambda r: (-r['pixels'], r['region'], r['bin']))
    return fronts[:MAX_FRONTS], {'flatRegions': len(fronts), 'omittedRegions': max(0, len(fronts)-MAX_FRONTS),
                                'omittedPaletteBins': max(0, len(palette)-MAX_PALETTE)}


def full_mask(shape, front):
    x, y, w, h = front['region']
    mask = np.zeros(shape, np.uint8)
    mask[y:y+h, x:x+w] = front['mask']
    return mask.astype(bool)
