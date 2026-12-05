"""Verify the optional anime parser's original source and one published model in a local cache."""
import argparse
from contextlib import contextmanager
import hashlib
import json
import os
from pathlib import Path
import shutil
import tempfile
import urllib.request

HERE=Path(__file__).resolve().parent
SPEC=json.loads((HERE/'vision'/'anime-see-through.json').read_bytes())
ANIME_CACHE=Path(os.environ.get('PUPPET_ANIME_DIR') or Path(os.getenv('LOCALAPPDATA',Path.home()/'.cache'))/'PuppetParsing'/'anime')


def digest(path):
    with path.open('rb') as stream:return hashlib.file_digest(stream,'sha256').hexdigest()


def ensure(path,url,expected,online,size=None):
    if path.is_file() and (size is None or path.stat().st_size==size) and digest(path)==expected:return
    if not online:raise ValueError(f'缺少已校验的动漫解析资产 {path}，请先运行 vision_anime_assets.py --fetch')
    path.parent.mkdir(parents=True,exist_ok=True)
    if size and shutil.disk_usage(path.parent).free<size:raise ValueError('磁盘剩余不足以缓存动漫模型')
    with tempfile.NamedTemporaryFile(dir=path.parent,delete=False) as draft:temp=Path(draft.name)
    try:
        with urllib.request.urlopen(url,timeout=90) as source,temp.open('wb') as out:
            shutil.copyfileobj(source,out,4*1024*1024)
        if (size is not None and temp.stat().st_size!=size) or digest(temp)!=expected:raise ValueError('下载长度或 SHA-256 不符 '+url)
        temp.replace(path)
    finally:temp.unlink(missing_ok=True)


def assets(online=False):
    tree=f"https://raw.githubusercontent.com/{SPEC['sourceRepository']}/{SPEC['sourceRevision']}/"
    hub=f"https://huggingface.co/{SPEC['modelRepository']}/resolve/{SPEC['modelRevision']}/"
    original=ANIME_CACHE/'official'
    for name,sha in SPEC['sourceSha256'].items():
        url=(hub+name[8:]) if name.startswith('weights-') else (tree+name)
        ensure(original/name,url,sha,online)
    name=SPEC['weightFile'];weight=ANIME_CACHE/'weights'/name
    ensure(weight,hub+name+'?download=true',SPEC['weightSha256'],online,SPEC['weightBytes'])
    return original,weight


@contextmanager
def inference_source(original):
    """Copy the reviewed model code into an isolated package. Omit automatic masks and training utilities."""
    with tempfile.TemporaryDirectory() as folder:
        root=Path(folder)
        for license_file in ('LICENSE','weights-LICENSE','weights-NOTICE'):
            shutil.copyfile(original/license_file,root/license_file)
        for name in SPEC['sourceSha256']:
            if not name.startswith('common/modules/'):continue
            source=(original/name).read_text('utf8');dest=root/name.removeprefix('common/')
            if name.endswith('/sam/__init__.py'):
                source=source.replace('from .predictor import SamPredictor','').replace('from .automatic_mask_generator import SamAutomaticMaskGenerator','')
                source='# Modified by svg-live2d: omit unused predictor and automatic mask imports.\n'+source
            if name.endswith('/extend_sam.py'):
                # The worker passes an already-converted RGB float tensor and never trains or exports tensors.
                source=source.replace('from utils.torch_utils import fix_params, img2tensor, tensor2img',
                                      'def fix_params(m): return m.requires_grad_(False)\n'
                                      'def img2tensor(x): return torch.as_tensor(np.array(x), dtype=torch.float32).permute(2,0,1).unsqueeze(0)')
                source='# Modified by svg-live2d: replace training helpers for the temporary tensor-only inference package.\n'+source
            dest.parent.mkdir(parents=True,exist_ok=True);dest.write_text(source,'utf8')
        yield root


if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__);parser.add_argument('--fetch',action='store_true')
    args=parser.parse_args();src,checkpoint=assets(args.fetch);print(f'已核验 {checkpoint} 与 {len(SPEC["sourceSha256"])} 项源文件和许可')
