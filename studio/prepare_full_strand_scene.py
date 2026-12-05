"""Put anonymous visible source fragments back into their original drawing slots and isolate the observed occluder."""
import argparse
import copy
import hashlib
import io
import json
from pathlib import Path
import tempfile
import xml.etree.ElementTree as ET

import numpy as np
from PIL import Image
from playwright.sync_api import sync_playwright

from observe import HERE, browser_for
from prepare_continuation_cases import capture_inputs, split_case
from score_hair_continuations import write_json

STUDY = HERE / 'examples/continuation-evidence/jza-holdout'
SIDE = 864


def save_svg(root, path):
    ET.ElementTree(root).write(path, encoding='utf-8', xml_declaration=True)


def fixture(original, folder, records, occluder):
    art = copy.deepcopy(original)
    lookup = {e.get('id'): e for e in art.iter() if e.get('id')}
    parents = {child: parent for parent in art.iter() for child in parent}
    visible = ET.parse(folder / 'visible.svg')
    pieces = {e.get('id'): e for e in visible.getroot()}
    ordered = {}
    for i, (_, source, _, _) in enumerate(records):
        ordered.setdefault(source, []).append(copy.deepcopy(pieces[f'ink-{i}']))
    # All seven original lines and the fixture hand use this layer's local coordinates.
    parent = parents[lookup[occluder['strokes'][0]]]
    assert all(parents[lookup[key]] is parent for key in occluder['strokes'])
    parent.append(copy.deepcopy(pieces['screen']))
    intact = copy.deepcopy(art)
    for source in occluder['strokes']:
        node = lookup[source]
        position = list(parent).index(node)
        parent.remove(node)
        for i, piece in enumerate(ordered.get(source, [])):
            parent.insert(position+i, piece)
    return art, intact, parent.get('id')


def capture(page, path, size, layer_id, isolate=False):
    page.goto(path.as_uri())
    matrix = page.evaluate("""([size,id,isolate])=>{
      const root=document.documentElement, layer=document.getElementById(id);
      root.setAttribute('width',size[0]);root.setAttribute('height',size[1]);root.setAttribute('preserveAspectRatio','none');
      if(isolate){
        const screen=document.getElementById('screen');
        for(let el=screen;el!==root;el=el.parentElement){
          for(const sibling of el.parentElement.children)
            if(sibling!==el&&sibling.style&&!['style','defs'].includes(sibling.localName))sibling.style.display='none';
        }
      }
      const m=layer.getScreenCTM();return [m.a,m.b,m.c,m.d,m.e,m.f];
    }""", [size,layer_id,isolate])
    rgba = Image.open(io.BytesIO(page.screenshot(omit_background=True))).convert('RGBA')
    return np.asarray(rgba), matrix


def prepare(out):
    protocol = json.loads((STUDY/'protocol.json').read_bytes())
    original = ET.parse(HERE/protocol['source']).getroot()
    _, _, w, h = map(float, original.get('viewBox').split())
    size = [SIDE, round(SIDE*h/w)]
    results = {}
    with tempfile.TemporaryDirectory() as tmp, sync_playwright() as api, browser_for(api) as browser:
        page = browser.new_page(viewport={'width':size[0], 'height':size[1]}, device_scale_factor=1)
        lines, _ = capture_inputs(browser,protocol)
        for case in protocol['cases']:
            name = case['id']; folder = STUDY/'prepared'/name
            dest = out/name; dest.mkdir(parents=True,exist_ok=True)
            alpha = np.asarray(Image.open(folder/'occluder.png'))
            records, _ = split_case(protocol,case,lines,alpha)
            art, intact, layer_id = fixture(original,folder,records,protocol)
            path = dest/'scene.svg'; save_svg(art,path)
            control = Path(tmp)/'intact.svg'; save_svg(intact,control)
            isolated, matrix = capture(page,path,size,layer_id,True)
            mask = isolated[:,:,3]; Image.fromarray(mask).save(dest/'screen-alpha.png')
            rgb, _ = capture(page,path,size,layer_id)
            baseline, _ = capture(page,control,size,layer_id)
            err = np.max(np.abs(rgb.astype(int)-baseline.astype(int)),axis=2)
            results[name]={'size':size,'sourceLayer':layer_id,'layerToAnalysisPixels':matrix,'visibleFragments':len(records),
                           'files':{p.name:hashlib.sha256(p.read_bytes()).hexdigest() for p in [path,dest/'screen-alpha.png']},
                           'neutralVersusIntactWithSameFront':{
                               'outsideMax':int(err[mask==0].max()),'outsideOver8':int((err[mask==0]>8).sum()),
                               'interiorMax':int(err[mask==255].max()),'interiorOver8':int((err[mask==255]>8).sum()),
                               'partialOver8':int((err[(mask>0)&(mask<255)]>8).sum())}}
        page.close()
    write_json(out/'inputs.json',results)
    print({k:v['neutralVersusIntactWithSameFront'] for k,v in results.items()})


if __name__=='__main__':
    p=argparse.ArgumentParser(description=__doc__);p.add_argument('out',type=Path)
    prepare(p.parse_args().out.resolve())
