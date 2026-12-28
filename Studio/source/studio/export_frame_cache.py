"""Local, optional lossless rasters for interrupted and revised Studio MP4 exports."""
import hashlib
import json
import os
import platform
import re
import struct
import tempfile
from pathlib import Path

HERE=Path(__file__).resolve().parent
RASTER_SOURCES=('display_raster.py','export-frame.mjs','export-media.mjs','export-raster.mjs','export_render.py')
PNG=b'\x89PNG\r\n\x1a\n\0\0\0\rIHDR'
END=b'\0\0\0\0IEND\xaeB\x60\x82'


def frame_image(data,size):
    if len(data)<45 or not data.startswith(PNG) or not data.endswith(END):return False
    return size is None or struct.unpack_from('>II',data,len(PNG))==size


def raster_id(browser,options):
    # SVG includes resolved resources, viewBox and the full raster dimensions.
    # Timing, background and audio are reapplied by the encoder every time.
    config=[browser,platform.system(),platform.release(),platform.machine(),
            options.get('rasterizer','display'),options.get('supersample',1)]
    digest=hashlib.sha256(json.dumps(config).encode())
    for name in RASTER_SOURCES:
        digest.update((HERE/name).read_bytes())
    return digest.hexdigest()


def cache_directory(options,project,output,progress):
    path=options.pop('frameCache',None)
    if path is None:return
    if options['format']!='mp4' or options.get('stage') is not None:
        raise ValueError('--frame-cache 仅用于原生单模型 MP4，不支持外接 --stage')
    root=Path(path).resolve()
    for file in (project,output,progress):
        if file is None:continue
        dest=Path(file).resolve()
        if root==dest or dest in root.parents or root/'studio-frames-v1' in (dest,*dest.parents):
            raise ValueError('帧缓存路径不能与输入、输出或进度文件重合')
    if root.exists() and not root.is_dir():raise ValueError('帧缓存需要目录')
    return root


class FrameCache:
    """One atomic record per resolved SVG. Only the newest frame is held in memory."""
    def __init__(self,root,browser,options):
        self.root=root
        self.raster=raster_id(browser,options)
        self.stats={'hits':0,'written':0,'invalid':0,'bytesWritten':0}

    def _file(self,key):
        if not isinstance(key,str) or not re.fullmatch('[0-9a-f]{64}',key):
            raise ValueError('帧缓存键无效')
        # A user can relocate the entire cache. Its internal shards stay local.
        folder=self.root/'studio-frames-v1'/self.raster/key[:2]
        file=folder/(key[2:]+'.frame')
        if file.resolve()!=file or file.is_symlink():raise ValueError('帧缓存目录或文件被链接占用')
        return file

    def _digest(self,key):
        return hashlib.sha256((self.raster+key).encode('ascii'))

    def lookup(self,key,size=None):
        file=self._file(key)
        check=self._digest(key)
        try:
            with file.open('rb') as stream:
                expected=stream.read(check.digest_size)
                image=stream.read()
        except FileNotFoundError:return
        check.update(image)
        if not frame_image(image,size) or check.digest()!=expected:
            self.stats['invalid']+=1
            return
        self.stats['hits']+=1
        return image

    def store(self,key,image,size=None):
        if not frame_image(image,size):raise ValueError('缓存只接受匹配画幅的完整 PNG 帧')
        file=self._file(key)
        check=self._digest(key)
        check.update(image)
        file.parent.mkdir(parents=True,exist_ok=True)
        temp=tempfile.NamedTemporaryFile(dir=file.parent,delete=False)
        try:
            with temp:
                temp.write(check.digest())
                temp.write(image)
            os.replace(temp.name,file)
        finally:Path(temp.name).unlink(missing_ok=True)
        self.stats['written']+=1
        self.stats['bytesWritten']+=check.digest_size+len(image)
