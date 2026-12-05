"""Single-subject visible semantics and orientation hypotheses from public ONNX models."""
import cv2
import numpy as np
import onnxruntime as ort
from PIL import Image

from weights import CACHE, checkpoint

PARTS = ("background", "hat", "hair", "sunglasses", "upper_clothes", "skirt",
         "pants", "dress", "belt", "left_shoe", "right_shoe", "face",
         "left_leg", "right_leg", "left_arm", "right_arm", "bag", "scarf")
MATERIALS = ("background", "body", "clothing", "hair")
MATERIAL = np.array([0, 2, 3, 2, 2, 2, 2, 2, 2, 2, 2, 1, 1, 1, 1, 1, 2, 2], np.uint8)
JOINTS = ("nose", "left_eye", "right_eye", "left_ear", "right_ear",
          "left_shoulder", "right_shoulder", "left_elbow", "right_elbow",
          "left_wrist", "right_wrist", "left_hip", "right_hip",
          "left_knee", "right_knee", "left_ankle", "right_ankle")
SCORE_FLOOR = 0.35
UNKNOWN_PART = 255
ORIENTATION_ADVANTAGE = .04
UPPER_CROP_FRACTIONS = (.83, .70, .55)
AGREEMENT_RADIUS_FRACTION = .085
RGB_MEAN = np.float32([123.675, 116.28, 103.53])
RGB_STD = np.float32([58.395, 57.12, 57.375])


def rotate_points(points, k, shape):
    h, w = shape[:2]
    x, y = np.asarray(points).T
    turns = ((x, y), (y, w - 1 - x), (w - 1 - x, h - 1 - y), (h - 1 - y, x))
    return np.column_stack(turns[k % 4])


def foreground_box(foreground):
    y, x = np.where(foreground > 0.58)
    h, w = foreground.shape
    if len(x) < 0.015 * w * h:
        return np.array([0, 0, w - 1, h - 1])
    x0, x1 = np.quantile(x, [0.002, 0.998])
    y0, y1 = np.quantile(y, [0.002, 0.998])
    return np.array([x0, y0, x1, y1])


class Models:
    def __init__(self, portrait=False, depth=False, *, offline=False):
        opts = ort.SessionOptions()
        opts.intra_op_num_threads = 4
        opts.inter_op_num_threads = 1
        self.parsing, self.pose = [
            ort.InferenceSession(str(checkpoint(name, offline=offline)), opts, providers=["CPUExecutionProvider"])
            for name in ("parsing.onnx", "pose.onnx")]
        self.portrait = None
        if portrait:
            from portrait import Portrait
            path = CACHE / "portrait.onnx"
            if not path.is_file():
                raise FileNotFoundError("请先按 README 转换动漫头像模型，或使用 --general 运行双模型版。")
            self.portrait = Portrait(path, opts)
        self.depth = None
        if depth:
            from depth_cues import Depth
            self.depth = Depth(checkpoint("depth.onnx", offline=offline), opts)

    def probabilities(self, rgb):
        small = Image.fromarray(rgb).resize((512, 512), Image.Resampling.BILINEAR)
        tensor = ((np.asarray(small, np.float32) - RGB_MEAN) / RGB_STD).transpose(2, 0, 1)[None]
        logits = self.parsing.run(None, {"pixel_values": tensor})[0][0].transpose(1, 2, 0)
        # Bound the working set on high-resolution originals. Output geometry stays in source coordinates.
        h, w = rgb.shape[:2]
        scale = min(1., 800 / max(h, w))
        size = (max(1, round(w * scale)), max(1, round(h * scale)))
        logits = cv2.resize(logits, size, interpolation=cv2.INTER_LINEAR)
        exp = np.exp(logits - logits.max(axis=2, keepdims=True))
        return exp / exp.sum(axis=2, keepdims=True)

    def pose_at(self, rgb, box, turns):
        rotated = np.rot90(rgb, turns)
        corners = rotate_points(box.reshape(2, 2), turns, rgb.shape)
        center = corners.mean(axis=0)
        box_w, box_h = np.maximum(np.ptp(corners, axis=0), 2.)
        width, height = 192, 256
        scale = max(box_w / width, box_h / height) * 1.25
        offset = center - np.array([width, height]) * scale / 2
        mat = np.float32([[1 / scale, 0, -offset[0] / scale], [0, 1 / scale, -offset[1] / scale]])
        crop = cv2.warpAffine(rotated, mat, (width, height))
        # Published rtmlib body7 path normalizes the OpenCV (BGR) input directly.
        tensor = ((crop[:, :, ::-1].astype(np.float32) - RGB_MEAN) / RGB_STD).transpose(2, 0, 1)[None]
        xs, ys = self.pose.run(None, {"input": tensor})
        scores = (xs[0].max(axis=1) + ys[0].max(axis=1)) / 2
        locations = np.column_stack([xs[0].argmax(axis=1), ys[0].argmax(axis=1)]) / 2
        points = rotate_points(locations * scale + offset, -turns, rotated.shape)
        visible = ((points >= 0) & (points < (rgb.shape[1], rgb.shape[0]))).all(axis=1)
        return points, scores * visible

    def orientations(self, rgb, box):
        poses = [self.pose_at(rgb, box, k) for k in range(4)]
        # Give each body joint a vote. One confident face can otherwise select an implausible torso.
        quality = np.array([np.clip(s[5:], 0, 1).mean() for _, s in poses])
        best = int(quality.argmax())
        chosen = best if quality[best] - quality[0] > ORIENTATION_ADVANTAGE else 0
        return poses, quality, chosen

    def refine_arms(self, rgb, box, turns, full_pose):
        """Select actual joint hypotheses supported at multiple scales in the chosen orientation."""
        rotated = np.rot90(rgb, turns)
        corners = rotate_points(box.reshape(2, 2), turns, rgb.shape)
        lo, hi = corners.min(axis=0), corners.max(axis=0)
        candidates = [full_pose]
        for fraction in UPPER_CROP_FRACTIONS:
            upper = hi.copy()
            upper[1] = lo[1] + fraction * (hi[1] - lo[1])
            crop = rotate_points(np.stack([lo, upper]), -turns, rotated.shape)
            crop_box = np.r_[crop.min(axis=0), crop.max(axis=0)]
            candidates.append(self.pose_at(rgb, crop_box, turns))
        points, scores = (v.copy() for v in full_pose)
        statuses = ["single_scale"] * len(JOINTS)
        radius = max(7., AGREEMENT_RADIUS_FRACTION * np.linalg.norm(hi - lo))
        for j in range(5, 11):
            xy = np.array([p[j] for p, _ in candidates])
            weights = np.clip([s[j] for _, s in candidates], 0, 1)
            distance = np.linalg.norm(xy[:, None] - xy[None, :], axis=2)
            agreement = np.exp(-2. * (distance / radius) ** 2)
            support = (agreement @ weights - weights) / max(1., weights.sum())
            merit = weights * (.6 + .4 * support)
            chosen = int(merit.argmax())
            points[j], scores[j] = xy[chosen], weights[chosen]
            peer = (distance[chosen] <= radius) & (weights >= SCORE_FLOOR)
            peer[chosen] = False
            statuses[j] = "multiscale_supported" if peer.any() else "unconfirmed"
        return points, scores, statuses

