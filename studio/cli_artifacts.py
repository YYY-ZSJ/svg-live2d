"""读取一次本地 CLI 请求，整批保存核验后生成的新文件。"""
import json
from pathlib import Path
import shutil
import sys


def request(value):
    if value is None:return {}
    if value=='-':text=sys.stdin.buffer.read().decode('utf-8-sig')
    elif value.lstrip().startswith(('{','[')):text=value
    else:text=Path(value).read_text(encoding='utf-8-sig')
    data=json.loads(text)
    if not isinstance(data,dict):raise ValueError('请求需要 JSON 对象')
    return data


def new_outputs(args,*names):
    outputs={k:v for k,v in vars(args).items() if k in names and v}
    paths={p.resolve() for p in outputs.values()}
    if len(paths)!=len(outputs) or any(paths.intersection(p.parents) for p in paths):
        raise ValueError('每个输出需要独立的新文件名')
    for key,path in outputs.items():
        if path.exists():raise FileExistsError('输出文件已存在 '+str(path))
        if key=='sheet' and path.suffix.lower()!='.png':raise ValueError('--sheet 使用 .png 文件')
    return outputs


def publish(folder,outputs):
    created=[]
    try:
        for key,target in outputs.items():
            target.parent.mkdir(parents=True,exist_ok=True)
            with (folder/key).open('rb') as src,target.open('xb') as dst:
                created.append(target)
                shutil.copyfileobj(src,dst)
    except BaseException:
        for path in created:path.unlink(missing_ok=True)
        raise
