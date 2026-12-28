"""Score a reopened sleeve correction against the damaged rest and the complete moving SVG."""
import argparse
import tempfile
from pathlib import Path

import cv2
import numpy as np
from playwright.sync_api import sync_playwright

from cloth_reference import EVIDENCE, fixture, rule, write_report
from cloth_visibility import in_region, layers, premultiplied, score
from observe import browser_for
from test_cloth_exposure import player
from test_cloth_metrics import peak_scores
from test_cloth_transfer import read, sha
from test_creation_chain import capture

ROOT = EVIDENCE / 'sobek-flower'
NAME = 'left-sleeve'


def at_scale(tmp, case, bounds, pages, scale):
    source, corrected, reference = pages
    times = rule(NAME, 'material-contour', case)['times']
    width = round(case['pixels'] * scale)
    full = dict(id='full', view=bounds, width=round(bounds[2]*scale), height=round(bounds[3]*scale))
    view = dict(id='crop', view=case['view'], width=width, height=width)

    def frames(page, key, target=view, sample=times):
        return capture(page, tmp/(key+'.zip'), target, sample)[1]

    original = frames(source, 'prior', full, [0])[0]
    repaired = frames(corrected, 'after', full, [0])[0]
    changed = int(np.any(original != repaired, axis=2).sum())
    truth, actual = frames(reference, 'truth'), frames(corrected, 'display')
    before = frames(source, 'cut')
    layers_ref, rest = layers(reference, view, case, times)
    layers_out, _ = layers(corrected, view, case, times)
    rows = []
    for i, (matrix, coverage) in enumerate(layers_ref):
        assert matrix == layers_out[i][0]
        inside, front = in_region(view, case['roi'], matrix, layers_ref[0][0], rest)
        values = score(truth[i], actual[i], coverage, layers_out[i][1], inside, front)
        error = np.abs(premultiplied(before[i]) - premultiplied(actual[i])).max(axis=2)
        border = cv2.dilate(inside.astype('uint8'), np.ones((3, 3), np.uint8)) != 0
        rows.append(dict(time=times[i], corrected=values,
                         changedOutside=int(((error > 8) & ~inside).sum()),
                         changedBeyondPixelFringe=int(((error > 8) & ~border).sum())))
    summary = peak_scores(times, rows, 'corrected')
    print(width, changed, *(p['value'] for p in summary.values() if isinstance(p, dict)), flush=True)
    return dict(scale=scale, displayPixels=width, full=full, restChanges=changed, peaks=summary, frames=rows)


def measure(browser, tmp, project):
    freeze = read(ROOT/'freeze.json')
    case, damaged = freeze['cases'][NAME], ROOT/'damaged-paths.json'
    assert sha(damaged.read_bytes()) == freeze['damagedInputsSha256']

    def model(missing):
        return fixture(tmp, NAME, missing, case=case, asset_root=ROOT, damaged_paths=damaged)

    raw, corrected = model(True), read(project)
    pages = [player(browser, tmp, key, data) for key, data in
             [('source', raw), ('reopened', corrected), ('reference', model(False))]]
    try:
        return [at_scale(tmp, case, raw['view'], pages, z) for z in (.5, 1, 1.5, 2, 4)]
    finally:
        for page in pages:
            page.close()


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('project', type=Path)
    parser.add_argument('output', type=Path)
    args = parser.parse_args()
    with tempfile.TemporaryDirectory() as tmp, sync_playwright() as api, browser_for(api) as browser:
        results = measure(browser, Path(tmp), args.project)
    write_report(args.output, dict(projectSha256=sha(args.project.read_bytes()), results=results))
    assert all(frame['changedBeyondPixelFringe'] == 0 for row in results for frame in row['frames'])
    assert all(not row['restChanges'] and row['peaks']['withinAreaAndBinaryHole']
               and row['peaks']['withinAreaAndSoftAlphaDeficit'] for row in results)
