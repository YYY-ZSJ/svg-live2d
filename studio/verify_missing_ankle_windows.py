"""Compare source-local shoe observations to the frozen baseline and exercise the joint editor."""
import argparse
import copy
import tempfile
import zipfile
from pathlib import Path
from unittest.mock import patch

import numpy as np

from import_svg import import_project
from observe import HERE
from verify_footwear_landmarks import check_editor
from verify_footwear_skin_evidence import archived_detector, digest
from verify_skin_regions import read
from verify_structure import command, write
from vision_footwear import Models, capture_registered, observe_views, review
from vision_footwear_region_benchmark import part_for_leaf

ROOT = HERE / 'examples/holdout/footwear-context/missing-ankles'
BASELINE = 'e16a8ca'
CANDIDATE_FREEZE = '19da135'


def development_case():
    marks = read(ROOT.parent / 'ankle-holdout/firkin/points.json')
    registered = read(ROOT.parent / 'ankle-review/protocol.json')['cases']
    joints = next(case['joints'] for case in registered if case['name'] == 'firkin')
    return {
        'name': 'firkin', 'source': '../ankle-holdout/firkin/source.svg',
        'sourceUrl': 'https://openclipart.org/detail/237788', 'sourceSha256': marks['sourceSha256'],
        'raster': marks['imageSize'], 'rgbSha256': marks['rgbSha256'],
        'visibleSamples': [{**p, 'surface': p['label']} for p in marks['points']],
        'manualJointPixels': {key.split('_')[0]: xy for key, xy in joints.items()},
        'expectedSeparateShoeWindows': 2,
    }


def score(model, ref, result, rgb, codes, table):
    context = result['footwearReview']['context']
    windows = context.get('paintWindowEvidence', {}).get('windows', [])
    parts = part_for_leaf(model, result['parts'])
    points, labels = [], {}
    for registration in ref['visibleSamples']:
        x, y = registration['xy']
        source = table.get(int(codes[y, x]))
        assert (source, rgb[y, x].tolist()) == (registration['source'], registration['rgb'])
        label = registration.get('side') if registration['surface'] == 'shoe' else 'other'
        labels.setdefault(source, set()).add(label)
        shoe = parts.get(source, {}).get('footwearReview', {})
        points.append({
            **registration, 'material': shoe.get('decision'), 'automaticSide': shoe.get('sideHypothesis'),
            'reason': shoe.get('reason'), 'shoeScores': {key: view['shoe'] for key, view in shoe.get('views', {}).items()},
        })

    matches, counterexamples = set(), 0
    for window in windows:
        x, y = window['pixel']
        assert table[int(codes[y, x])] == window['source']
        assert not {'side', 'root', 'tip', 'weights'} & window.keys()
        classes = labels.get(window['source'], set())
        matches.update(classes & {'left', 'right'})
        counterexamples += int('other' in classes)
    expected = ref['expectedSeparateShoeWindows']
    applicable = 'paintWindowEvidence' in context
    passed = len(matches) == len(windows) == expected and counterexamples == 0
    return {
        'rawOrReviewedAnkles': context['ankles'], 'windows': windows, 'points': points,
        'registeredSidesAtWitness': sorted(matches), 'windowsOnNonShoeReferences': counterexamples,
        'unlabelledWitnesses': sum(window['source'] not in labels for window in windows),
        'missingModelAnkles': applicable, 'windowGate': passed if applicable else None,
    }


def measure(detector, views, context, model, rgb, codes, table, models):
    # Both detectors get exactly the same parsed pixels and independent copies of the pose observation.
    with patch.dict(detector.__globals__, {'observe_views': lambda *_: (views, copy.deepcopy(context))}):
        return detector(model, rgb, codes, table, models)


def score_pair(baseline, views, context, model, ref, rgb, codes, table, models):
    inputs = (views, context, model, rgb, codes, table, models)
    original = measure(baseline, *inputs)
    result = measure(review, *inputs)
    assert original['parts'] == result['parts']
    assert original['footwearReview']['counts'] == result['footwearReview']['counts']
    return result, score(model, ref, result, rgb, codes, table)


def compare_case(ref, dest, models, baseline):
    dest.mkdir(parents=True, exist_ok=True)
    source = ROOT / ref['source']
    assert digest(source.read_bytes()) == ref['sourceSha256']
    with tempfile.TemporaryDirectory() as tmp:
        work = Path(tmp)
        project = work / 'input.json'
        write(project, import_project(source))
        command(project, [{'op': 'structure.analyze'}])
        model = read(project)
        rgb, codes, table, capture = capture_registered(project, model['view'], max(ref['raster']), ref['rgbSha256'])
        inputs = (ref, rgb, codes, table, models)
        views, natural = observe_views(rgb, models)
        missing = {**natural, 'ankles': {}}
        _, natural_score = score_pair(baseline, views, natural, model, *inputs)
        result, missing_score = score_pair(baseline, views, missing, model, *inputs)
        report = {
            'sourceSha256': ref['sourceSha256'], 'capturedSha256': capture, 'baseline': BASELINE,
            'candidateFreeze': CANDIDATE_FREEZE,
            'evaluatedModuleSha256LF': {
                file: digest((HERE / file).read_text('utf8').encode())
                for file in ('vision_footwear.py', 'vision_footwear_regions.py', 'vision_footwear_skin.py')
            },
            'weightsSha256': result['footwearReview']['weightsSha256'], 'humanCorrectionSeconds': None,
            'conditions': {'natural': natural_score, 'missingAnkleAblation': missing_score},
            'materialAndAxisDecisionsEqualBaseline': True,
        }
        if ref['manualJointPixels']:
            view = np.array(model['view'])
            positions = {side + '_ankle': (view[:2] + xy * view[2:] / ref['raster']).tolist()
                         for side, xy in ref['manualJointPixels'].items()}
            command(project, [{'op': 'structure.import', 'value': result}])
            windows = missing_score['windows']
            saved = check_editor(project, ref, positions, work, dest, windows)
            assisted, measured = score_pair(baseline, views, missing, read(saved), *inputs)
            report['conditions']['reviewedPointsOnAblation'] = measured
            report['windowUiExercised'] = bool(windows)
            command(saved, [{'op': 'structure.import', 'value': assisted}])
            with zipfile.ZipFile(dest / 'editable.zip', 'w', zipfile.ZIP_DEFLATED) as archive:
                archive.write(saved, 'ankles.svgrig.json')
                archive.writestr('CREDITS.txt', ref['sourceUrl'] + ' · Openclipart CC0')
    write(dest / 'result.json', report)
    print(ref['name'], [(key, len(r['windows']), r['windowGate']) for key, r in report['conditions'].items()], flush=True)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('output', type=Path)
    args = parser.parse_args()
    models = Models(offline=True)
    baseline = archived_detector(BASELINE)
    for registration in [development_case(), *read(ROOT / 'protocol.json')['cases']]:
        compare_case(registration, args.output / registration['name'], models, baseline)
