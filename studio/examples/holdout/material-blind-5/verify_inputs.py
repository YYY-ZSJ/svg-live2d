"""Validate the frozen source-only material references. No classifier is loaded."""
import argparse
import hashlib
import json
import sys
import tempfile
from pathlib import Path

from PIL import Image

ROOT=Path(__file__).resolve().parent
sys.path.insert(0,str(ROOT.parents[2]))
from import_svg import import_project
from vision_capture import grab


def digest(data):
    return hashlib.sha256(data).hexdigest()


def check_case(work,key,entry,render,registry_dir=ROOT):
    folder=registry_dir/key;svg=folder/entry['original'];ref_file=folder/'reference.json';png=folder/'original.png'
    assert digest(svg.read_bytes())==entry['originalSha256']
    assert digest(ref_file.read_bytes())==entry['referenceSha256']
    assert digest(png.read_bytes())==entry['pngFileSha256']
    ref=json.loads(ref_file.read_bytes());art=Image.open(png).convert('RGB')
    assert ref['sourceSha256']==entry['originalSha256'] and list(art.size)==ref['rasterSize']==entry['rasterSize']
    assert digest(art.tobytes())==ref['rgbSha256']==entry['rgbSha256']
    points=[tuple(p) for row in ref['samples'].values() for p in row]
    w,h=art.size
    assert len(set(points))==len(points)==entry['scoredPoints'] and len(points)>=40
    assert {label:len(row) for label,row in ref['samples'].items()}==entry['sampleCounts']
    assert all(0<=x<w and 0<=y<h for x,y in points)
    assert len(ref['seeds'])<=4 and all([x,y] in ref['samples'][label] for label,x,y in ref['seeds'])
    if render:
        model=import_project(svg);file=work/(key+'.json')
        file.write_text(json.dumps(model,ensure_ascii=False),encoding='utf8')
        assert model['view']==entry['svgViewBox']
        rgb,codes,names=grab(file,model['view'],max(w,h),offline=True)
        assert digest(rgb.tobytes())==ref['rgbSha256'] and len(names)==entry['nativeDrawables']
        x,y=ref['motion']['paintSeed'];assert names[int(codes[y,x])]==ref['motion']['referencePaintId']
        hits=[names[int(codes[y,x])] for _,x,y in ref['seeds']];assert len(set(hits))==len(hits)
        if 'visibleNativeSourceIds' in ref:
            assert hits==ref['seedNativeSourceIds'] and len(hits)==4
            visible={label:[names.get(int(codes[y,x])) for x,y in row] for label,row in ref['samples'].items()}
            assert visible==ref['visibleNativeSourceIds']
            covered=[paint for row in visible.values() for paint in row if paint is not None]
            outside=[paint for paint in covered if paint not in hits]
            assert len(covered)==entry['coveredRegisteredPoints']
            assert len(outside)==entry['outsideSeedPaintCoveredPoints']
            assert len(set(outside))==entry['distinctNativePaintsAtOutsidePoints']
    return len(points)


if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--render',action='store_true',help='Render the original white-background SVG and its native paint-ID pass offline')
    parser.add_argument('--registry',type=Path,default=ROOT/'freeze.json',help='Load another source-only cohort with the same reference format')
    args=parser.parse_args();registry=json.loads(args.registry.read_bytes())
    cases=registry['cases']
    expected_authors=registry.get('registeredAuthors',5)
    assert expected_authors>0 and len(cases)==expected_authors
    assert len({v['author'].casefold() for v in cases.values()})==len({v['originalSha256'] for v in cases.values()})==expected_authors
    with tempfile.TemporaryDirectory() as tmp:
        counts={key:check_case(Path(tmp),key,entry,args.render,args.registry.parent) for key,entry in cases.items()}
    assert sum(counts.values())==registry['registeredPoints']
    print(json.dumps({'authors':len(cases),'points':counts,'total':sum(counts.values()),'sourceRenderChecked':args.render}))
