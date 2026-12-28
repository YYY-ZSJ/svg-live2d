"""增量任务只信任成功记录，执行过程单独记录在本地。"""
import hashlib
import json
import os
import re
import subprocess
from tempfile import NamedTemporaryFile
import time


def read_json(path):
    with open(path, encoding='utf-8-sig') as f:
        return json.load(f)


def save_json(path, data):
    path.parent.mkdir(parents=True, exist_ok=True)
    with NamedTemporaryFile('w', dir=path.parent, delete=False, encoding='utf8') as f:
        json.dump(data, f, indent=2, ensure_ascii=False)
        f.write('\n')
    os.replace(f.name, path)


def digest(value):
    return hashlib.sha256(json.dumps(value, sort_keys=True, ensure_ascii=False).encode()).hexdigest()


def sha(path):
    with path.open('rb') as f:
        return hashlib.file_digest(f, 'sha256').hexdigest()


def brief_text(text):
    text = re.sub(r'data:[^,\s]*;base64,[^\s"\x27]*', '[图片数据省略]', text, flags=re.I)
    return re.sub(r'[A-Za-z0-9+/]{100,}={0,2}', '[长编码省略]', text)


def tail(log, limit=320):
    with log.open('rb') as f:
        f.seek(max(0, log.stat().st_size - 2048))
        return brief_text(f.read().decode('utf8', 'replace').strip())[-limit:]


class Build:
    def __init__(self, root, cache, plan=False):
        self.root, self.cache, self.plan = root, cache, plan
        self.path = cache / 'state.json'
        self.state = read_json(self.path) if self.path.is_file() else {}
        self.tasks = self.state.setdefault('tasks', {})
        self.changed = []
        self.hits = []

    def outputs(self, files):
        found = {}
        for name in files:
            path = self.root / name
            if not path.is_file() or not path.stat().st_size:
                return None
            found[str(name)] = sha(path)
        return found

    def run(self, name, cmd):
        log = self.cache / 'logs' / (name + '.log')
        log.parent.mkdir(parents=True, exist_ok=True)
        env = dict(os.environ, PYTHONUTF8='1', PYTHONDONTWRITEBYTECODE='1')
        with log.open('wb') as f:
            result = subprocess.run(cmd, cwd=self.root, env=env, stdout=f, stderr=f,
                                    stdin=subprocess.DEVNULL, shell=False)
            if result.returncode:
                f.flush()
                raise RuntimeError(f'{name} 失败，详见 {log}\n{tail(log)}')
    def step(self, name, inputs, files, command):
        key = digest(inputs)
        saved = self.tasks.get(name, {})
        if saved.get('key') == key and self.outputs(files) == saved['outputs']:
            self.hits.append(name)
            return
        self.changed.append(name)
        if self.plan:
            return
        self.tasks.pop(name, None)
        save_json(self.path, self.state)
        self.run(name, command)
        outputs = self.outputs(files)
        if not outputs:
            raise ValueError(f'{name} 缺少输出，详见 {self.cache / "logs"}')
        self.tasks[name] = dict(key=key, outputs=outputs, checked=int(time.time()))
        save_json(self.path, self.state)
