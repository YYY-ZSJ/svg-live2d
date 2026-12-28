"""Split a moving path, then edit its shared control and replay the saved player."""
import argparse
import json
import math
import tempfile
from pathlib import Path

from playwright.sync_api import sync_playwright
from observe import browser_for, pack
from reproduce_bound_contour import QUERY, TIMES, fixture, proposal
from score_hair_continuations import write_json
from test_compound_paint import download
from test_continuation_play import editor, exec_cmd, rig
from test_export_media import difference, screenshot_surface, truth_page


def warp(amount, targets):
    offsets = [[0, 0] for _ in range(9)]
    offsets[4] = [amount, -amount]
    return {'op':'deformer.set','value':{'id':'bend','kind':'warp','targets':targets,
            'axes':[{'parameter':'swing','keys':[-1,0,1]}],
            'grid':{'bounds':[2,3,80,50],'cols':2,'rows':2},
            'keys':[{'at':[1],'value':{'offsets':offsets}}]}}


def bind(page, mode):
    exec_cmd(page, warp(3, []))
    exec_cmd(page, {'op':'deformer.bind','id':'bend','target':'coat','bounds':[0,0,80,50],'cols':2,'rows':2})
    if mode == 'warp':
        return warp(8, ['coat'])
    exec_cmd(page, {'op':'deformer.remove','id':'bend'})
    exec_cmd(page, {'op':'skeleton.set','value':{'id':'rest','x':0,'y':0,'angle':0,'length':30}})
    skin = rig(page)['skins'][0]
    skin['vertexWeights'] = [{'wrist':1} for _ in skin['mesh']['vertices']]
    skin['vertexWeights'][4] = {'wrist':1, 'rest':1}
    exec_cmd(page, {'op':'skin.set','value':skin})
    skin['vertexWeights'][4] = {'rest':1}
    return {'op':'skin.set','value':skin}


def independent_split(source, destination):
    # Build the same two shapes and bind each separately, without the split command or mesh links.
    m = json.loads(source.read_bytes())
    group = m['source']['svg'][-1]
    group[2][1]['d'] = 'M15 14h18v16H15z'
    group.append(['path',{'id':'coat-island','fill':'#4a6593','d':'M54 21h12v10H54z'}])
    r = m['rig']
    r['skins'].append({**r['skins'][0],'target':'coat-island','id':'independent'})
    for d in r['deformers']:
        d['targets'].append('coat-island')
    write_json(destination, m)


def replay(browser, project):
    html = project.with_suffix('.html')
    pack(project, html)
    page = truth_page(browser, html, (384,256), geometry=True)
    frames = []
    for t in TIMES:
        image = screenshot_surface(page, t)
        state = page.evaluate('t=>window.renderTruth(t).modeling', t)
        assert not state['folded']
        frames.append((image, state['meshes']))
    page.close()
    return frames


def check_islands(page):
    result = page.evaluate("""async ()=>{
      const {disjointFill}=await import('studio/skin-appearance.mjs');
      const svg=document.querySelector('svg'),node=svg.getElementById('coat'),defs=document.createElementNS(svg.namespaceURI,'defs');
      svg.prepend(defs);
      const probe=node.cloneNode(false);probe.id='probe';node.before(probe);
      const outer='M15 14h18v16H15z',both=outer+'m39 7h12v10H54z';
      const rows=[];
      for(const [d,attrs] of [
        [outer+'M16 15v5h4v-5z',{'fill-rule':'evenodd'}],
        [outer+'M30 13h20v12H30z',{}], [outer+'M33 13h20v12H33z',{}],
        [both,{stroke:'black'}], [both,{fill:'url(#gradient) red'}],
        [both,{'clip-path':'url(#clip)'}], [both,{}]
      ]){
        probe.setAttribute('d',d);
        for(const [k,v] of Object.entries(attrs))probe.setAttribute(k,v);
        const island=disjointFill(probe,defs,()=>'split-probe');
        rows.push(Boolean(island));
        if(island){
          const group=svg.getElementById(island.id);
          rows.push(group.children.length,group.lastChild.getBBox().x);
          probe.style.opacity='0.4';probe.setAttribute('fill','red');island.sync();
          rows.push(group.style.opacity,group.getAttribute('fill'));
          probe.setAttribute('d',outer);island.sync();
          rows.push(group.children.length,group.firstChild.getAttribute('d')===outer);
          group.remove();
        }
        for(const k of Object.keys(attrs))probe.removeAttribute(k);
        probe.removeAttribute('style');
      }
      probe.remove();defs.remove();return rows;
    }""")
    assert result == [False]*6 + [True, 2, 54, '0.4', 'red', 1, True], result


def check(browser, work, mode):
    base = work / 'input.json'
    write_json(base, fixture(work))
    page = editor(browser, work, base, 'editor')
    change = bind(page, mode)
    before = rig(page)
    reference, saved = work/'edited.json', work/'edited-split.json'
    exec_cmd(page, change)
    download(page, reference)
    page.locator('#undo').click()
    assert rig(page) == before
    split = proposal(page)
    assert split['sharedMesh'] == 'coat-skin', split
    exec_cmd(page, split['command'])
    assert rig(page)['skins'] == before['skins']
    assert rig(page)['meshLinks'][0]['target'] == QUERY['splitId']
    page.locator('#undo').click()
    assert rig(page) == before
    page.locator('#redo').click()
    download(page, work/'untouched.json')
    exec_cmd(page, change)
    download(page, saved)
    page.close()
    original = replay(browser, reference)
    if mode == 'warp':
        page = truth_page(browser, reference.with_suffix('.html'), (384,256))
        check_islands(page)
        page.close()
    after = replay(browser, saved)
    manual = work/'manual.json'
    independent_split(reference, manual)
    separate = replay(browser, manual)
    changed = difference(replay(browser, work/'untouched.json')[2][0], after[2][0])
    assert changed['over8'] > 0 and not after[2][1]['coat']['affine'], changed
    errors, diffs, controls = [], [], []
    for (a, master), (b, pieces), (c, _) in zip(original, after, separate, strict=True):
        expected = master['coat']['surfaceMap']['svg']
        for key in ('coat', QUERY['splitId']):
            actual = pieces[key]['surfaceMap']['svg']
            errors.extend(math.dist(p,q) for p,q in zip(actual,expected,strict=True))
        diffs.append(difference(a,b))
        controls.append(difference(b,c)['max'])
    assert max(errors) < 1e-5 and max(controls) == 0, (max(errors),controls)
    assert not any(d['max'] for d in diffs), diffs
    return {'maxVertexError':max(errors),'editedPixelsOver8':changed['over8'],'vsIndependentMax':controls,
            'unsplitWithin2':all(not d['over2'] for d in diffs),'vsUnsplit':diffs}


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('report', type=Path)
    out = parser.parse_args().report
    with tempfile.TemporaryDirectory() as tmp, sync_playwright() as api, browser_for(api) as browser:
        results = {mode:check(browser, Path(tmp), mode) for mode in ('warp','vertexWeights')}
    out.parent.mkdir(parents=True, exist_ok=True)
    write_json(out, results)
    print(results)
