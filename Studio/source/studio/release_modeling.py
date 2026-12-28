"""Stage the modeling tools from their source and build the offline exercises."""
import json
import shutil
import subprocess
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SKILL_FILES = {'SKILL.md', 'agents', 'scripts', 'assets', 'references', 'template'}
MODELING_FILES = {'example', 'preview', 'README.md', 'tools.json', 'rebuild.mjs', 'search.mjs', 'flat-study.mjs'}
TYPES = {'.blend', '.css', '.gif', '.html', '.jpg', '.js', '.json', '.jsonl', '.md',
         '.mjs', '.png', '.py', '.svg', '.yaml'}


def read_tools(source):
    return json.loads((source / 'modeling/tools.json').read_text(encoding='utf-8'))


def copy_files(folder, dest, include):
    for path in folder.rglob('*'):
        rel = path.relative_to(folder)
        if rel.parts[0] not in include:
            continue
        if any(p.startswith('.') or p in {'node_modules', '__pycache__'} for p in rel.parts):
            continue
        if not path.is_file() or path.suffix not in TYPES:
            continue
        if path.is_symlink() or not path.resolve().is_relative_to(folder.resolve()):
            raise ValueError(f'不能打包外部引用 {rel}')
        (dest / rel).parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(path, dest / rel)


def stage_skills(dest, complete):
    folders = [item['skill'] for item in read_tools(ROOT)] if complete else ['svg-live2d']
    for folder in folders:
        copy_files(ROOT / folder, dest / folder, SKILL_FILES)
        for src in (ROOT / 'LICENSE', ROOT / 'docs/RIGHTS.md'):
            shutil.copyfile(src, dest / folder / src.name)
    if complete:
        copy_files(ROOT / 'modeling', dest / 'modeling', MODELING_FILES)


def build_labs(root):
    """Generate from the copies that will ship. No prebuilt pages or local caches."""
    source = root / 'source'
    dest = root / 'modeling'
    dest.mkdir()
    subprocess.run(['node', 'modeling/search.mjs', '--check'], cwd=source, check=True,
                   stdout=subprocess.DEVNULL)
    with tempfile.TemporaryDirectory(dir=root.parent) as work:
        out = Path(work) / 'examples'
        subprocess.run(['node', 'modeling/rebuild.mjs', '--out', out], cwd=source, check=True,
                       stdout=subprocess.DEVNULL)
        for tool in read_tools(source):
            sample = out / tool['folder']
            shutil.copyfile(sample / (tool['page'] + '.html'), dest / (tool['id'] + '.html'))
            shutil.copyfile(sample / tool['preview'], dest / (tool['id'] + '.svg'))


def copy_showcase(root):
    previews = Path('examples/previews')
    dest = root / 'source' / previews
    dest.mkdir(parents=True)
    for name in ('sunna-v14.gif', 'sunna-v14-detail.gif'):
        shutil.copyfile(ROOT / previews / name, dest / name)
