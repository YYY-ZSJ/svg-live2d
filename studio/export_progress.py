"""Optional per-export status. Only replacement of this job's own file is allowed."""
import json
import os
import tempfile
from pathlib import Path
from time import monotonic,sleep


# Reserve the last five points for flushing the encoder and publishing the file.
PHASES={'loading':0,'audio':1,'render':2,'encode':96,'publish':99,'done':100}
UPDATE_SECONDS=.25
SHARING_DELAYS=(.005,.01,.02,.04,.08,.16)


def _shared_io(action):
    # Windows can briefly deny either side of a concurrent read and replace.
    for delay in (*SHARING_DELAYS,None):
        try:return action()
        except PermissionError as error:
            if delay is None:raise PermissionError('进度文件持续被占用，请用短时读取方式查看进度') from error
            sleep(delay)


def read_progress(path):
    """Open one complete snapshot, releasing the file before parsing it."""
    return json.loads(_shared_io(Path(path).read_bytes))


class ExportProgress:
    def __init__(self,path,project,output):
        self.path=None
        self.start=monotonic()
        self.previous=None
        self.frame=self.frames=self.percent=0
        self.phase=None
        if path is None:return
        path=Path(path).absolute()
        target=path.resolve()
        for source in [Path(project).resolve(),Path(output).resolve()]:
            if target==source or source in target.parents or target in source.parents:
                raise ValueError('进度路径不能与输入或输出重合')
        if path.exists() or path.is_symlink():
            raise FileExistsError('进度文件已存在，请另选文件名')
        path.parent.mkdir(parents=True,exist_ok=True)
        self.path=path
        self.update('loading')

    def _replace(self,temp):
        # Recheck ownership on every attempt, including after a sharing violation.
        if not os.path.samestat(self.previous,self.path.lstat()):
            raise FileExistsError('进度文件已被替换，停止写入')
        os.replace(temp,self.path)

    def _publish(self,state):
        path=self.path
        # A sibling temporary file keeps rename on one volume. Readers always
        # see either the previous complete UTF-8 document or the new one.
        fd,name=tempfile.mkstemp(dir=path.parent)
        temp=Path(name)
        try:
            with os.fdopen(fd,'w',encoding='utf8') as stream:
                json.dump(state,stream,ensure_ascii=False,separators=(',',':'))
                identity=os.fstat(stream.fileno())
            if self.previous is None:
                if os.name=='nt':os.rename(temp,path)
                else:os.link(temp,path)
            else:
                _shared_io(lambda:self._replace(temp))
            self.previous=identity
        finally:
            temp.unlink(missing_ok=True)

    def update(self,phase,frame=None,frames=None,error=None):
        if not self.path:return
        if frame is not None:self.frame=frame
        if frames is not None:self.frames=frames
        now=monotonic()
        if phase==self.phase and now-self.last<UPDATE_SECONDS:return
        if phase=='render' and self.frames:
            available=PHASES['encode']-PHASES['render']-1
            percent=PHASES['render']+available*self.frame//self.frames
        else:
            percent=PHASES.get(phase,self.percent)
        state={'phase':phase,'frame':self.frame,'frames':self.frames,
               'percent':percent,'elapsedMs':round((now-self.start)*1000)}
        if error is not None:
            message=str(error).strip().splitlines()
            state['error']=(message[0] if message else type(error).__name__)[:240]
        self._publish(state)
        self.percent=percent
        self.phase=phase
        self.last=now

    def __enter__(self):
        return self

    def __exit__(self,kind,error,_trace):
        if kind is None:
            self.update('done')
        else:
            try:self.update('failed',error=error)
            except OSError:pass  # Preserve the original failure if status storage also failed.
