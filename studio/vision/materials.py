"""Guided visible-material ownership; all geometric quantities are in source pixels."""
import cv2
import numpy as np

from models import MATERIAL, MATERIALS, UNKNOWN_PART

MATERIAL_MARGIN = 0.20
MIN_MATERIAL_SCORE = 0.52
MIN_PART_GROUP_SUPPORT = .18
MIN_PART_SHARE = .50
PALETTE = np.uint8([[31, 39, 54], [242, 157, 121], [65, 177, 161], [143, 121, 238]])


def group_probabilities(probabilities):
    return np.stack([probabilities[:, :, MATERIAL == i].sum(axis=2)
                     for i in range(len(MATERIALS))], axis=2)


def guided_materials(rgb, groups):
    """Local linear RGB guided upsampling with one shared 3×3 covariance per neighborhood."""
    h, w = rgb.shape[:2]
    sh, sw = groups.shape[:2]
    # Estimate filters on the parsing grid; evaluate them with the original full-resolution line art.
    size = (sw, sh)
    guide = cv2.resize(rgb, size, interpolation=cv2.INTER_AREA).astype(np.float32) / 255
    radius = max(3, round(max(sw, sh) * .018))
    box = (2 * radius + 1,) * 2

    def mean(x):
        return cv2.blur(x, box, borderType=cv2.BORDER_REFLECT101)

    mu, prior = mean(guide), mean(groups)
    cov = np.empty((sh, sw, 3, 3), np.float32)
    for i in range(3):
        for j in range(i + 1):
            v = mean(guide[:, :, i] * guide[:, :, j]) - mu[:, :, i] * mu[:, :, j]
            cov[:, :, i, j] = cov[:, :, j, i] = v
        cov[:, :, i, i] += 0.0025
    cross = np.stack([mean(guide[:, :, i, None] * groups) - mu[:, :, i, None] * prior
                      for i in range(3)], axis=2)
    slopes = np.linalg.solve(cov, cross)
    bias = mean(prior - (slopes * mu[:, :, :, None]).sum(axis=2))
    output = cv2.resize(bias, (w, h))
    for i in range(3):
        a = cv2.resize(mean(slopes[:, :, i, :]), (w, h))
        output += a * (rgb[:, :, i, None].astype(np.float32) / 255)
    np.clip(output, 0., 1., out=output)
    return output / np.maximum(1e-6, output.sum(axis=2, keepdims=True))


def owners(rgb, probabilities, expert=None, turns=0, whole=None):
    h, w = rgb.shape[:2]
    groups = group_probabilities(probabilities)
    scores = guided_materials(rgb, groups)
    head_box = expert.merge(rgb, probabilities, scores, turns, whole) if expert else None
    visible = scores.argmax(axis=2).astype(np.uint8)
    sorted_scores = np.sort(scores, axis=2)
    uncertain = ((sorted_scores[:, :, -1] < MIN_MATERIAL_SCORE) |
                 ((sorted_scores[:, :, -1] - sorted_scores[:, :, -2]) < MATERIAL_MARGIN))
    parts = np.zeros((h, w), np.uint8)
    for group in range(1, len(MATERIALS)):
        ids = np.flatnonzero(MATERIAL == group)
        highest = np.full((h, w), -1., np.float32)
        inside = visible == group
        for part in ids:
            evidence = cv2.resize(probabilities[:, :, part], (w, h))
            use = inside & (evidence > highest)
            highest[use] = evidence[use]
            parts[use] = part
        if len(ids)>1:
            group_support=cv2.resize(groups[:,:,group],(w,h))
            unresolved=(group_support<MIN_PART_GROUP_SUPPORT) | (highest<MIN_PART_SHARE*group_support)
            parts[inside & unresolved]=UNKNOWN_PART
    return visible, parts, uncertain, head_box

