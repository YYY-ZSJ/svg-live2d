"""Compare visible SVG paints to reviewed parts using a frozen ViT-S/14 image descriptor."""
import numpy as np
from PIL import Image

from vision.weights import checkpoint

PATCH_SIZE=14
LONG_SIDE_PATCHES=32
WITH_COLOR=.55
WITHOUT_COLOR=.70
KIND_MARGIN=.12
WEIGHT_NAME='dinov2-small.onnx'


def normalized(values):
    return values/np.maximum(np.linalg.norm(values,axis=-1,keepdims=True),1e-8)


def feature_grid(rgb):
    import onnxruntime as ort
    try:
        weight=checkpoint(WEIGHT_NAME,offline=True)
    except (OSError,ValueError) as error:
        raise ValueError('请先运行 python studio/vision/weights.py dinov2-small.onnx 准备已校验的模型') from error
    height,width=rgb.shape[:2]
    rows,cols=[max(1,round(side*LONG_SIDE_PATCHES/max(height,width))) for side in (height,width)]
    image=Image.fromarray(rgb).resize((cols*PATCH_SIZE,rows*PATCH_SIZE),Image.Resampling.BICUBIC)
    tensor=np.asarray(image,dtype=np.float32)/255
    tensor=(tensor-np.float32([.485,.456,.406]))/np.float32([.229,.224,.225])
    options=ort.SessionOptions();options.intra_op_num_threads=4
    session=ort.InferenceSession(str(weight),options,providers=['CPUExecutionProvider'])
    state=session.run(['last_hidden_state'],{'pixel_values':tensor.transpose(2,0,1)[None]})[0]
    return normalized(state[0,1:].reshape(rows,cols,-1))


def sample_axis(coord,extent,cells):
    location=np.clip((coord+.5)*cells/extent-.5,0,cells-1)
    left=location.astype(int);fraction=location-left
    return ((left,1-fraction),(np.minimum(left+1,cells-1),fraction))


def paint_descriptors(grid,pixel_shape,by_part):
    """Bilinear coverage on the original pixel grid, including only a part's visible source pixels."""
    rows,cols,channels=grid.shape;height,width=pixel_shape
    result={}
    for part,pixels in by_part.items():
        if not len(pixels):continue
        y,x=np.unravel_index(pixels,pixel_shape)
        counts=np.zeros(rows*cols)
        along_x=sample_axis(x,width,cols)
        for iy,wy in sample_axis(y,height,rows):
            for ix,wx in along_x:
                counts+=np.bincount(iy*cols+ix,weights=wy*wx,minlength=rows*cols)
        # Thin strokes may occupy only a few pixels. Preserve their ambiguity for local review.
        result[part]=normalized(np.einsum('i,ij->j',counts,grid.reshape(-1,channels)))
    return result


def context_match(id_,previous,descriptors,seeds,color):
    feature=descriptors.get(id_)
    if feature is None:return None
    best={}
    for seed in seeds:
        key=seed['id'];kind=seed['kind'];similarity=float(np.clip(feature@descriptors[key],-1,1))
        if kind not in best or similarity>best[kind][0]:best[kind]=(similarity,key)
    ranked=sorted(best.items(),key=lambda item:(-item[1][0],item[0]))
    if not ranked:return None
    kind,(score,seed)=ranked[0]
    margin=score-(ranked[1][1][0] if len(ranked)>1 else 0)
    if margin<KIND_MARGIN or score<WITH_COLOR:return None
    if color and color['kind']!=kind:return None
    if not color and (previous!='unknown' or score<WITHOUT_COLOR):return None
    match={'kind':kind,'seed':seed,'cosine':round(score,5),'kindMargin':round(margin,5)}
    if color:match.update(colorSeed=color['seed'],deltaE76=color['deltaE76'],normalizedDistance=color['normalizedDistance'])
    return match
