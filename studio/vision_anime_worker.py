"""Isolated offline See-through SemanticSAM worker. Supply a JSON list of {image,output} filenames."""
import json
import hashlib
from pathlib import Path
import sys
from time import perf_counter
import numpy as np
from PIL import Image
import torch
from vision_anime_assets import assets,inference_source,SPEC


def load_net(source,weight):
    sys.path.insert(0,str(source))
    try:from modules.semanticsam import SemanticSam
    finally:sys.path.pop(0)
    # Match the authors' 'h_hq' + 'mlp_variant' inference configuration. No base SAM download.
    with torch.device('meta'):net=SemanticSam(class_num=19)
    packed=torch.load(weight,weights_only=True,mmap=True,map_location='cpu')
    params=packed.get('state_dict',packed)
    net.load_state_dict(params,strict=True,assign=True)
    return net.to(device='cpu',dtype=torch.float32).eval()


def run(manifest):
    checked=perf_counter();official,weights=assets();verify_seconds=perf_counter()-checked
    torch.set_num_threads(min(6,torch.get_num_threads()))
    with inference_source(official) as pkg:
        start=perf_counter();net=load_net(pkg,weights);load_seconds=perf_counter()-start
        for job in manifest:
            rgb=np.array(Image.open(job['image']).convert('RGB'));x=torch.from_numpy(rgb).to(torch.float32).permute(2,0,1)[None]
            start=perf_counter()
            with torch.inference_mode():raw=net.inference([x])[0].cpu().numpy()
            seconds=perf_counter()-start
            if raw.shape!=(19,*rgb.shape[:2]) or not np.isfinite(raw).all():raise ValueError('模型输出尺寸或分值异常')
            # Retain all 19 signed masks; visible-material pooling runs outside the optional Torch environment.
            np.savez_compressed(job['output'],logits=raw.astype('float16'),rgbSha256=hashlib.sha256(rgb.tobytes()).hexdigest(),
                                weightSha256=SPEC['weightSha256'],seconds=np.float64(seconds),
                                loadSeconds=np.float64(load_seconds),verifySeconds=np.float64(verify_seconds))
            print(json.dumps({'file':str(job['image']),'seconds':round(seconds,3),'weights':SPEC['weightSha256']},ensure_ascii=False),flush=True)


if __name__=='__main__':run(json.loads(Path(sys.argv[1]).read_bytes()))
