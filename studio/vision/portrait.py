"""A portrait expert applied locally in the face coordinate frame, with bounded edge-guided fusion."""
import cv2
import numpy as np
import onnxruntime as ort
from PIL import Image

from materials import guided_materials
from models import RGB_MEAN, RGB_STD

PORTRAIT_MATERIAL = np.uint8([0,1,1,1,1,1,2,1,1,2,1,1,1,1,1,2,2,3,2])
GUIDED_SHARE = .25
EXPERT_SHARE = .94


def head_box(rgb, probabilities):
    h, w = rgb.shape[:2]
    face = probabilities[:, :, 11]
    if .75 <= w/h <= 1.4 and (probabilities[:, :, 2]+face).mean() >= .24:
        return 0, 0, w, h
    count, _, stats, _ = cv2.connectedComponentsWithStats(np.uint8(face > .45))
    if count < 2:
        return None
    x,y,fw,fh,area = stats[1+np.argmax(stats[1:,cv2.CC_STAT_AREA])]
    if area < .0006 * face.size:
        return None
    sx, sy = w/face.shape[1], h/face.shape[0]
    side = min(max(fw*sx,fh*sy)*3.35, min(h,w)*.94)
    cx, cy = (x+fw/2)*sx, (y+fh*.42)*sy
    left = int(np.clip(round(cx-side/2),0,max(0,w-round(side))))
    top = int(np.clip(round(cy-side/2),0,max(0,h-round(side))))
    return left, top, min(w,left+round(side)), min(h,top+round(side))


class Portrait:
    def __init__(self, path, options):
        self.session = ort.InferenceSession(str(path), options, providers=["CPUExecutionProvider"])

    def one_view(self, rgb, inspect=False):
        sample = np.asarray(Image.fromarray(rgb).resize((512,512),Image.Resampling.BILINEAR),np.float32)
        tensor = ((sample-RGB_MEAN)/RGB_STD).transpose(2,0,1)[None]
        logits = self.session.run(None,{"rgb":tensor})[0][0]
        # Accumulate four material classes before upsampling or mirroring.
        exp = np.exp(logits-logits.max(axis=0))
        material = np.stack([exp[PORTRAIT_MATERIAL==c].sum(axis=0) for c in range(4)],axis=2) / exp.sum(axis=0)[:,:,None]
        if inspect:
            labels = logits.argmax(axis=0)
            eyes = np.isin(labels, (4, 5))
            _, skin_x = np.where(labels==1)
            large_face = (len(skin_x) > .075*labels.size and np.ptp(skin_x) > .23*labels.shape[1])
            return material, bool(large_face and eyes.mean()>.0007 and material[:,:,3].mean()>.035)
        return material

    def portrait_view(self, rgb):
        h,w = rgb.shape[:2]
        if not .75 <= w/h <= 1.4:
            return None
        direct, plausible = self.one_view(rgb, inspect=True)
        return direct if plausible else None

    def patch(self, rgb, turns):
        upright = np.rot90(rgb,turns)
        direct = self.one_view(upright)
        mirrored = self.one_view(upright[:,::-1])[:,::-1]
        avg = np.ascontiguousarray(np.rot90((direct+mirrored)*.5,-turns))
        raw = cv2.resize(avg,(rgb.shape[1],rgb.shape[0]))
        guided = guided_materials(rgb,avg)
        return raw * (1-GUIDED_SHARE) + guided * GUIDED_SHARE

    def merge(self, rgb, probabilities, body_scores, turns, whole):
        box = (0,0,rgb.shape[1],rgb.shape[0]) if whole is not None else head_box(rgb,probabilities)
        if not box:
            return None
        x,y,x1,y1 = box
        crop = rgb[y:y1,x:x1]
        entire = (x,y,x1,y1) == (0,0,rgb.shape[1],rgb.shape[0])
        if entire:
            direct = whole if whole is not None else self.one_view(crop)
            body_scores[:] = cv2.resize(direct,(rgb.shape[1],rgb.shape[0]))
            return box
        expert = self.patch(crop, turns)
        yy,xx = np.indices(crop.shape[:2], dtype=np.float32)
        distance = np.minimum(np.minimum(yy,xx),np.minimum(y1-y-1-yy,x1-x-1-xx))
        t = np.clip(distance / max(1,min(crop.shape[:2])*.20),0,1)
        limb = probabilities[:,:,12:16].sum(axis=2)
        limb = cv2.resize(limb,(rgb.shape[1],rgb.shape[0]))[y:y1,x:x1]
        head = probabilities[:,:,2] + probabilities[:,:,11]
        head = cv2.GaussianBlur(head, (0,0), max(1.,.012*min(head.shape)))
        head = cv2.resize(head,(rgb.shape[1],rgb.shape[0]))[y:y1,x:x1]
        trust_body = np.clip((body_scores[y:y1,x:x1].max(axis=2)-.6)/.35,0,1)
        # Off-distribution portrait crops can hallucinate a face in a patterned background.
        share = (EXPERT_SHARE * t*t*(3-2*t) * (1-limb) * head * (1-.87*trust_body))[:,:,None]
        scores = body_scores[y:y1,x:x1]
        scores[:] = scores * (1-share) + expert * share
        return box

