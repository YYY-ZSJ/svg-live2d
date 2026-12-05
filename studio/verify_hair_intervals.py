"""Compare two masked-contour rules at two search distances before opening the source answers."""
import argparse
import hashlib
import json
import tempfile
from pathlib import Path

from score_hair_continuations import CASE_DIR, infer, save_candidate, score, write_json


def compare(inputs, out, replay=False):
    protocol = json.loads((inputs / 'protocol.json').read_bytes())
    study = json.loads((CASE_DIR / 'bridge-protocol.json').read_bytes())
    for name, digest in protocol['preparedSha256'].items():
        if hashlib.sha256((inputs / name).read_bytes()).hexdigest() != digest:
            raise ValueError('输入与登记摘要不符 ' + name)
    conditions = {}
    out.mkdir(parents=True, exist_ok=True)
    picked = None
    for condition in study['conditions']:
        rule, gap = condition['rule'], condition['maxGapPx']
        observations = {}
        for case in protocol['cases']:
            name = case['id']
            folder = inputs / 'prepared' / name
            records, measured = infer(folder, {**protocol, 'maxGapPx': gap}, single_interval=rule == 'single-interval')
            measured['rule'] = rule
            observations[name] = measured
            if rule == 'single-interval' and gap == 192 and measured['ordered'] and (picked is None or name == 'hand-right'):
                picked = (folder, records, measured)
        scored = {}
        for name, measured in observations.items():
            truth = json.loads((inputs / 'prepared' / name / 'hidden-reference.json').read_bytes())
            scored[name] = {'inferred': measured['ordered'], 'alternatives': measured['alternatives'], 'scores': score(measured, truth)}
        counts = {selection: {key: sum(case['scores'][selection][key] for case in scored.values())
                              for key in ('tp', 'fp', 'fn')} for selection in ('nearest', 'ordered', 'orderedPlusAlternatives')}
        conditions[f'{rule}/{gap}'] = {'cases': scored, 'total': counts}
    write_json(out / 'scores.json', {'experiment': study['experiment'], 'sourceSha256': protocol['sourceSha256'],
                                     'inputProtocolSha256': hashlib.sha256((inputs / 'protocol.json').read_bytes()).hexdigest(),
                                     'coordinateSpace': 'analysis pixels', 'conditions': conditions})
    print({k: v['total']['ordered'] for k, v in conditions.items()})
    if picked:
        folder, records, measured = picked
        project = save_candidate(folder, out, records, measured, protocol)
        if replay:
            from playwright.sync_api import sync_playwright
            from observe import browser_for
            from test_continuation_play import exercise, playback
            with tempfile.TemporaryDirectory() as tmp, sync_playwright() as api, browser_for(api) as browser:
                work = Path(tmp)
                saved, link = exercise(browser, work, project, out)
                checks = playback(browser, work, saved, link, protocol, out, case_dir=inputs)
            write_json(out / 'checks.json', {'inferenceUsedHiddenData': False, 'bindingConfirmation': 'scripted local review',
                                            'case': folder.name, 'playback': checks})
    elif replay:
        print('所有条件均未产生可回放的推断连接')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('out', type=Path)
    parser.add_argument('--inputs', type=Path, default=CASE_DIR)
    parser.add_argument('--replay', action='store_true')
    args = parser.parse_args()
    compare(args.inputs.resolve(), args.out.resolve(), args.replay)
