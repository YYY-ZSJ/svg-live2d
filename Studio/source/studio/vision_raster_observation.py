"""Lossless source observations for reviewing a reconstructed SVG on its original pixel grid."""
import base64
import hashlib
from io import BytesIO
import json

import numpy as np
from PIL import Image


def digest(observation):
    return hashlib.sha256(json.dumps(observation,sort_keys=True,separators=(',',':'),ensure_ascii=False).encode('utf8')).hexdigest()


def png(array):
    stream=BytesIO();Image.fromarray(array).save(stream,format='PNG')
    return base64.b64encode(stream.getvalue()).decode('ascii')


def capture(rgb,codes,table):
    if max(table,default=0)>0xffffff or set(table)!=set(range(1,len(table)+1)):
        raise ValueError('重建区域的编号无法保存为 24 位连续索引')
    paint=np.stack([(codes>>shift).astype(np.uint8) for shift in (16,8,0)],axis=2)
    return {'format':'rgb8-id24-png-v1','rgbPng':png(rgb),'regionPng':png(paint),'regionIds':[table[n] for n in range(1,len(table)+1)]}


def restore(model,ref):
    source=model.get('provenance',{});obs=source.get('rasterObservation')
    if not obs or obs.get('format')!='rgb8-id24-png-v1' or digest(obs)!=ref.get('rasterObservationSha256') or ref.get('imageSha256')!=source.get('imageSha256'):
        raise ValueError('保存的原始像素观察已变化，请重新导入图片或对当前 SVG 重新分析')
    size=tuple(ref['pixelSize'])
    def read(key):
        with Image.open(BytesIO(base64.b64decode(obs[key],validate=True))) as image:
            if image.format!='PNG' or image.mode!='RGB' or image.size!=size:raise ValueError('原图的像素观察与登记尺寸或通道不同')
            return np.array(image)
    rgb=read('rgbPng');paint=read('regionPng').astype(np.uint32)
    codes=(paint[:,:,0]<<16)|(paint[:,:,1]<<8)|paint[:,:,2]
    groups=obs['regionIds']
    if len(set(groups))!=len(groups) or int(codes.max())>len(groups):raise ValueError('像素观察引用了不存在的重建区域')
    return rgb,codes,dict(enumerate(groups,1))
