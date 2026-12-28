"""Run the Studio release checks and build the tested ZIP from one clean Git revision."""
import argparse
import hashlib
import json
import os
import re
import subprocess
import sys
import tarfile
import tempfile
import time
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]
PROFILE = 'studio/examples/creator-release.json'
CREATOR_SET = {'neko', 'kimono', 'ponytail', 'wuhon', 'tux', 'julio', 'sobek'}
AUTHORING = {'stilg4r', 'allorge'}
MIN_NODE_TESTS = 150
PYTHON = [sys.executable, '-B', '-X', 'utf8']


def sha(path):
    with path.open('rb') as stream:
        return hashlib.file_digest(stream, 'sha256').hexdigest()


def read(path):
    return json.loads(path.read_bytes())


def check_node(log):
    counts = {k: int(v) for k, v in re.findall(r'^# (tests|pass|fail|cancelled|skipped|todo) (\d+)\s*$',
                                              log.read_text(encoding='utf8'), re.M)}
    if counts.get('tests', 0) < MIN_NODE_TESTS or counts.get('pass') != counts['tests'] or any(
            counts.get(k) != 0 for k in ('fail', 'cancelled', 'skipped', 'todo')):
        raise ValueError(f'Node 有未执行或未通过的检查 {counts}')
    return counts


def check_authoring(path):
    cases = read(path)['cases']
    if set(cases) != AUTHORING:
        raise ValueError('缺少完整创作角色')
    for case, result in cases.items():
        export = result['export']
        if (result['frames'] != 25 or export['pngFrames'] != 25 or export['video']['frames'] != 24
                or not result['cleanCommandRebuild'] or not result['reopenedFramesMatch']
                or not result['undoRedoPixelExact'] or not export['sequencePixelExact']):
            raise ValueError(f'完整创作检查不全 {case}')
        for still in (export, export['oppositeExtreme']):
            if still['standaloneSvgVsStage']['max'] or not (path.parent / still['file']).is_file():
                raise ValueError(f'独立 SVG 回放不一致或缺失 {case}')


def check_surfaces(path):
    cases = read(path)
    notes = []
    for name in ('warp', 'vertexWeights'):
        result = cases[name]
        if result['vsIndependentMax'] != [0]*6 or result['maxVertexError'] >= 1e-5:
            raise ValueError(f'拆片后主网格与独立绑定不一致 {name}')
        if not result['unsplitWithin2']:
            peak = max(d['max'] for d in result['vsUnsplit'])
            notes.append(f'{name} 与未拆路径的四倍成像仍有差异，峰值 {peak}/255，未通过 2/255 外观检查')
    return notes


def check_archive(archive, path):
    result = read(path)
    if (result['archiveSha256'] != sha(archive) or result['hashes'] != 'passed'
            or result['browser'] == 'not-run' or result['networkRequests'] != 0):
        raise ValueError('未完成同一份 ZIP 的离线浏览器验证')
    if set(result.get('modeling', [])) != {'base', 'hands', 'limbs', 'torso', 'garments', 'skin'}:
        raise ValueError('六项建模试摆未全部完成离线交互检查')
    projects = result['projects']
    if len(projects) != len(CREATOR_SET) or {p['id'] for p in projects} != CREATOR_SET:
        raise ValueError('固定七角色清单不符')
    for p in projects:
        if (p['repackedEditorPlayer'] != 'byte-identical' or not p['downloadReopen'] or not p['undoRedo']
                or len(p['paintCheck']['editedRgbSha256']) != 3):
            raise ValueError(f"离线改稿或入口重建检查缺失 {p['id']}")
    return result


def verify(out, source, report):
    def run(name, command):
        log = out / (name + '.log')
        row = {'stage': name, 'log': log.name}
        report['steps'].append(row)
        print(f'[{name}] {log}', flush=True)
        start = time.monotonic()
        with log.open('wb') as stream:
            proc = subprocess.run(command, cwd=source, stdout=stream, stderr=subprocess.STDOUT)
        row.update(exitCode=proc.returncode, seconds=round(time.monotonic() - start, 2))
        if proc.returncode:
            raise RuntimeError(f"{name} 未通过，请查看 {log}\n" + log.read_bytes()[-1800:].decode('utf8', 'replace'))
        return log

    tests = sorted(p.relative_to(source) for p in (source / 'studio').glob('test[-_]*.mjs')
                   if not p.name.endswith('_fixture.mjs'))
    for required in ('test-model.mjs','test_modeling_deformers.mjs','test_structure_inspection.mjs'):
        if Path('studio',required) not in tests:
            raise ValueError(f'缺少必要的 Node 检查 {required}')
    report['node'] = check_node(run('node', ['node', '--test', '--test-concurrency=4', '--test-reporter=tap', *tests]))
    run('vector-import', [*PYTHON, 'studio/test_vector_diagnostics_ui.py'])
    run('spine-export', [*PYTHON, '-m', 'unittest', 'discover', '-s', 'studio', '-p', 'test_spine*.py'])
    run('bound-contour', [*PYTHON, 'studio/reproduce_bound_contour.py', out / 'bound-contour.json'])
    split = read(out / 'bound-contour.json')
    if (len(split['bound']) != 6 or any(f['max'] for f in split['bound'])
            or not any(f['over8'] for f in split['unbound'])):
        raise ValueError('已绑定轮廓拆分结果或丢失绑定的反例不符')
    run('contour-surface', [*PYTHON, 'studio/test_contour_surface.py', out / 'contour-surface.json'])
    report['appearanceNotes'] = check_surfaces(out / 'contour-surface.json')
    for note in report['appearanceNotes']:
        print(note, flush=True)
    for name in ('auto_curve', 'hair_fragments', 'modeling_deformers_editor', 'creation_chain', 'export_display', 'exposure_range'):
        run(name, [*PYTHON, f'studio/test_{name}.py', out / name])
        if name == 'creation_chain':
            check_authoring(out / name / 'checks.json')
        if name == 'modeling_deformers_editor':
            evidence = read(out / name / 'deformer-browser.json')
            if evidence['mouse']['nonlinearHairWithNativeBlinkPoses'] != 4 or evidence['sleeve']['editorPlayerTimes'] != 8:
                raise ValueError('变形器验收姿态不全')

    run('release-assets', [*PYTHON, 'studio/test_release_assets.py'])
    candidate = source.parent / 'candidate.zip'
    run('build', [*PYTHON, 'studio/release.py', PROFILE, candidate])
    run('offline', [*PYTHON, 'studio/test_release.py', candidate, out / 'offline.json'])
    result = check_archive(candidate, out / 'offline.json')
    name = f"svg-live2d-studio-creator-{report['commit'][:12]}.zip"
    report.update(archive=name, sha256=result['archiveSha256'], files=result['files'], browser=result['browser'])
    candidate.replace(out / name)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('output', type=Path, help='新的空目录，发行依据为当前 HEAD，未提交修改不参与')
    out = parser.parse_args().output.resolve()
    out.mkdir(parents=True, exist_ok=True)
    if any(out.iterdir()):
        parser.error('请指定新的空目录，避免误用旧发行包')
    commit = subprocess.check_output(['git', 'rev-parse', '--verify', 'HEAD^{commit}'], cwd=ROOT, text=True).strip()
    print('验证提交', commit, flush=True)
    report = {'commit': commit, 'profile': PROFILE, 'passed': False, 'steps': []}
    for key in ('PYTHONOPTIMIZE', 'PYTHONPATH', 'NODE_OPTIONS'):
        os.environ.pop(key, None)
    try:
        with tempfile.TemporaryDirectory(dir=out) as tmp:
            source = Path(tmp) / 'source'
            archive = Path(tmp) / 'source.tar'
            subprocess.run(['git', '-c', 'core.autocrlf=false', 'archive', '--format=tar', '-o', archive, commit],
                           cwd=ROOT, check=True)
            with tarfile.open(archive) as snapshot:
                snapshot.extractall(source, filter='data')
            if (source / 'studio/verify_release.py').read_text(encoding='utf8') != Path(__file__).read_text(encoding='utf8'):
                raise ValueError('发行验证脚本与 HEAD 不同，请先保存到提交')
            report.update(profileSha256=sha(source / PROFILE), python=sys.version.split()[0],
                          nodeVersion=subprocess.check_output(['node', '-v'], text=True).strip())
            verify(out, source, report)
        report['passed'] = True
    except Exception as exc:
        report['error'] = str(exc)
        raise
    finally:
        (out / 'verification.json').write_text(json.dumps(report, ensure_ascii=False, indent=2) + '\n', encoding='utf8')
    print(report['archive'], report['sha256'])


if __name__ == '__main__':
    main()
