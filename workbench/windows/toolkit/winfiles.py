"""Windows 原生选择器。嵌入式 Python 不需要 Tk 或额外的桌面运行库。"""
import ctypes as c
from ctypes import wintypes as w
from pathlib import Path

FILTERS = {
    'film':('成片与 PNG 序列包','*.mp4;*.webm;*.gif;*.zip'),
    'video':('视频或动图','*.mp4;*.webm;*.gif;*.avi;*.mov;*.mkv'),
    'project':('SVG、PSD、角色或分场工程','*.svg;*.psd;*.json'),
    'rig':('角色工程','*.json'),
    'svg':('分层 SVG','*.svg'),
    'picture':('参考原画','*.png;*.jpg;*.jpeg;*.webp'),
    'json':('分件与发束标注','*.json'),
    'psd':('分层 PSD','*.psd'),
}

class FileName(c.Structure):
    _fields_ = [
        ('size',w.DWORD), ('owner',w.HWND), ('instance',w.HINSTANCE), ('filter',w.LPCWSTR),
        ('custom',w.LPWSTR), ('maxCustom',w.DWORD), ('index',w.DWORD), ('file',w.LPWSTR),
        ('capacity',w.DWORD), ('fileTitle',w.LPWSTR), ('maxTitle',w.DWORD), ('initial',w.LPCWSTR),
        ('title',w.LPCWSTR), ('flags',w.DWORD), ('fileOffset',w.WORD), ('extOffset',w.WORD),
        ('defExt',w.LPCWSTR), ('data',w.LPARAM), ('hook',c.c_void_p), ('template',w.LPCWSTR),
        ('reserved',c.c_void_p), ('unused',w.DWORD), ('flagsEx',w.DWORD)
    ]

class BrowseInfo(c.Structure):
    _fields_ = [('owner',w.HWND), ('root',c.c_void_p), ('name',w.LPWSTR), ('title',w.LPCWSTR),
                ('flags',w.UINT), ('callback',c.c_void_p), ('data',w.LPARAM), ('image',c.c_int)]

def owner():
    get = c.windll.user32.GetForegroundWindow
    get.restype = w.HWND
    return get()

def choose_file(kind,title=None):
    label,patterns = FILTERS[kind]
    buf = c.create_unicode_buffer(32768)
    ofn = FileName(size=c.sizeof(FileName),owner=owner(),index=1,
                   file=c.cast(buf,w.LPWSTR),capacity=len(buf),title=title or '选择'+label,
                   filter=label+'\0'+patterns+'\0\0',
                   flags=0x80000 | 0x1000 | 0x800 | 0x8 | 0x4)  # Explorer、文件和路径须存在、保留当前目录
    win = c.windll.comdlg32
    if win.GetOpenFileNameW(c.byref(ofn)):
        return Path(buf.value)
    error = win.CommDlgExtendedError()
    if error:
        raise OSError(f'无法选择文件，Windows 错误 {error}')
    return None

def choose_folder():
    shell = c.windll.shell32
    ole = c.windll.ole32
    hr = ole.CoInitializeEx(None,2)
    try:
        buf = c.create_unicode_buffer(260)
        info = BrowseInfo(owner=owner(),title='选择作品保存位置。每次制作都会另建文件夹。',
                          name=c.cast(buf,w.LPWSTR),flags=0x01|0x50)
        browse = shell.SHBrowseForFolderW
        browse.restype = c.c_void_p
        selected = browse(c.byref(info))
        if not selected:
            return None
        try:
            if not shell.SHGetPathFromIDListW(c.c_void_p(selected),buf):
                raise OSError('请选择一个本地文件夹')
            return Path(buf.value)
        finally:
            ole.CoTaskMemFree(c.c_void_p(selected))
    finally:
        if hr in (0,1):
            ole.CoUninitialize()

def workspace():
    buf = c.create_unicode_buffer(260)
    personal = 5
    hr = c.windll.shell32.SHGetFolderPathW(None,personal,None,0,buf)
    base = Path(buf.value) if hr==0 and buf.value else Path.home()
    return base/'SVG Live2D Studio 作品'

def choose_save(filename):
    # 只把目录无关的建议文件名交给用户。Windows 负责另存和替换确认。
    buf = c.create_unicode_buffer(32768)
    safe = Path(filename).name.rstrip('. ')
    buf.value = safe[:230] if safe else 'Studio.json'
    ext = Path(buf.value).suffix[1:]
    pattern = '*.'+ext if ext else '*.*'
    ofn = FileName(size=c.sizeof(FileName),owner=owner(),index=1,
                   file=c.cast(buf,w.LPWSTR),capacity=len(buf),title='从 Studio 另存',
                   filter=f'当前文件 ({pattern})\0{pattern}\0所有文件\0*.*\0\0',
                   defExt=ext or None,flags=0x80000 | 0x800 | 0x8 | 0x4 | 0x2)
    win = c.windll.comdlg32
    if win.GetSaveFileNameW(c.byref(ofn)):
        return Path(buf.value)
    error = win.CommDlgExtendedError()
    if error:
        raise OSError(f'无法另存文件，Windows 错误 {error}')
    return None
