"""Optional local 4.2 pixel comparison. No SDK, artwork or network required by Studio."""
import argparse
import base64
import io
import json
from pathlib import Path
import subprocess
from tempfile import TemporaryDirectory
from zipfile import ZipFile

import numpy as np
from PIL import Image, ImageDraw, ImageFont

from observe import browser_for, open_page, pack, sync_playwright

from interop_deform_raster import (
    GROUPS, HEIGHT, TIMES, WIDTH, ZOOM, coverage, make_atlas, measure, premultiplied, proof_row, raster,
)

READER = Path(__file__).with_name('interop-reader-deform-pixels.mjs')


def call(request, sdk=None):
    args = ['node', str(READER)] + ([str(sdk)] if sdk else [])
    return json.loads(subprocess.check_output(args, input=json.dumps(request).encode()))


def image(raw):
    with Image.open(io.BytesIO(raw)) as img:
        return np.array(img.convert('RGBA'))


def studio_page(browser, root, model):
    src, html = root/'art.json', root/'editor.html'
    src.write_text(json.dumps(model), encoding='utf8')
    pack(src, html, 'editor')
    return open_page(browser, html, (900, 600), False, offline=True)


def export_bundle(page, root):
    file = page.evaluate("""async () => {
      const {packExchange}=await import('studio/interop-spine-package.mjs');
      const {file,report}=await packExchange(studio.snapshot(),{atlasSize:512});
      if(report.losses.length)throw Error(report.losses.join(' / '));
      return await new Promise(resolve=>{
        const reader=new FileReader();
        reader.onload=()=>resolve(reader.result.split(',')[1]);reader.readAsDataURL(file);
      });
    }""")
    with ZipFile(io.BytesIO(base64.b64decode(file))) as z:
        data = json.loads(z.read('skeleton.json'))
        atlas = root/'skeleton.atlas'
        atlas.write_bytes(z.read('skeleton.atlas'))
        png = atlas.read_text(encoding='utf8').splitlines()[0]
        decoded = image(z.read(png))
        (root/'images').mkdir(exist_ok=True)
        assert png == 'images/atlas-1.png'
        (root/png).write_bytes(z.read(png))
    return data, atlas, decoded


def frames(page, model, name, skin, times, mask):
    encoded = page.evaluate("""async ([m,name,skin,times,mask,width,height])=>{
      const {openExportFrame}=await import('studio/export-frame.mjs');
      const clip=m.animation.clips.find(c=>c.label===name);
      m.animation={...m.animation,...clip,clips:[],loop:false};
      const outfit=m.interop['spine-4.2'].variants.find(o=>o.name===skin);
      m.rig.outfitStack=outfit?[outfit.id]:[];
      if(!mask)m.rig.attachments=m.rig.attachments.filter(a=>a.kind!=='clip');
      const frame=await openExportFrame(m,{readPixels:true,width,height});
      try{
        const images=[];
        for(const t of times)images.push((await frame.pixels(t)).toDataURL().split(',')[1]);
        return images;
      }finally{frame.close();}
    }""", [model, name, skin, times, mask, WIDTH*ZOOM, HEIGHT*ZOOM])
    return [base64.b64decode(raw) for raw in encoded]


def capture(page, root, payload):
    for phase, record in payload.items():
        if phase == 'source':
            continue
        for i, (name, skin) in enumerate(GROUPS):
            for mask in [True, False]:
                encoded = frames(page, record['model'], name, skin, TIMES, mask)
                for j, png in enumerate(encoded):
                    shot(root, phase, i, j, mask).write_bytes(png)


def shot(root, phase, group, index, mask):
    return root/f'{phase}-{group}-{index}-{int(mask)}.png'


def read_frames(payload, atlas, packed, new_atlas, sdk):
    variants = {'source':payload['source']}
    for phase in ['original', 'weighted', 'edited']:
        variants[phase] = payload[phase]['data']
    result = call(dict(atlas=atlas.read_text(encoding='utf8'), variants=variants, times=TIMES), sdk)
    variants = {'packed':packed, 'reopened':payload['reopened']['data']}
    result.update(call(dict(atlas=new_atlas.read_text(encoding='utf8'), variants=variants, times=TIMES), sdk))
    return result


def filter_probe(page, model, row, texture, x, y):
    d = model['resources']['spine.'+texture+'.png']['data']
    return page.evaluate("""async ([base64,xy,x,y,w,h,k])=>{
      const canvas=document.createElement('canvas');
      canvas.width=w*k;canvas.height=h*k;
      const cx=canvas.getContext('2d',{willReadFrequently:true});
      const [left,top]=xy[0],[right,bottom]=xy[2],[r,t]=xy[3];
      if(Math.abs(r-right)>1e-5||Math.abs(top-t)>1e-5||x/k<=left||y/k<=top||x/k>=right||y/k>=bottom||
          (x+.5-left*k)/(right-left)<(y+.5-top*k)/(bottom-top))throw Error('probe must be inside an axis-aligned triangle');
      const tile=new Image();tile.src='data:image/png;base64,'+base64;await tile.decode();
      const a=k*(right-left)/tile.width,d=k*(bottom-top)/tile.height;
      const alpha=()=>cx.getImageData(x,y,1,1).data[3];
      function sample(quality){
        cx.reset();cx.imageSmoothingQuality=quality;
        cx.setTransform(a,0,0,d,k*left,k*top);cx.drawImage(tile,0,0);return alpha();
      }
      const low=sample('low'),high=sample('high');
      const svg=new Image();
      svg.src='data:image/svg+xml,'+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="'+w*k+'" height="'+h*k+'"><image width="'+tile.width+'" height="'+tile.height+'" href="'+tile.src+'" transform="matrix('+[a,0,0,d,k*left,k*top].join(' ')+')"/></svg>');
      await svg.decode();cx.reset();cx.drawImage(svg,0,0);
      return {low, high,svg:alpha()};
    }""", [d,row['bare'][0],x,y,WIDTH,HEIGHT,ZOOM])


def aperture_probe(page, root, poses):
    # Peak discrepancy of the ideal reference, on opaque ink. Draw only the
    # official aperture and a solid rectangle to exclude mesh filtering.
    i, j = GROUPS.index(('ripple','default')), TIMES.index(.222)
    polygon = poses['source'][i*len(TIMES)+j]['window']
    x, y = 231, 122
    ink, visible = native_pair(root, 'original', i, j)
    assert ink[y,x,3] == 255
    alpha, _ = coverage(polygon)
    actual = int(visible[y,x,3])
    standalone = page.evaluate("""async ([window,x,y,w,h,k])=>{
      const c=document.createElement('canvas');
      c.width=w*k;c.height=h*k;
      const g=c.getContext('2d'),image=new Image();
      const root='<svg xmlns="http://www.w3.org/2000/svg" width="'+c.width+'" height="'+c.height+
        '" viewBox="0 0 '+w+' '+h+'">';
      const mask='<defs><clipPath id="cut"><polygon points="'+window.join(' ')+'"/></clipPath></defs>';
      image.src='data:image/svg+xml,'+encodeURIComponent(root+mask+
        '<rect width="100%" height="100%" clip-path="url(#cut)"/></svg>');
      await image.decode();g.drawImage(image,0,0);
      return g.getImageData(x,y,1,1).data[3];
    }""", [polygon,x,y,WIDTH,HEIGHT,ZOOM])
    return dict(t=TIMES[j], xy=[x,y], studio=actual, ideal8=float(255*alpha[y,x]), svg=standalone)


def native_pair(root, phase, group, index):
    return [premultiplied(image(shot(root, phase, group, index, flag).read_bytes())) for flag in [False,True]]


def changes(phase, selected, current, previous):
    key = 'unchanged' if phase=='edited' and not selected else phase
    values = {}
    for label, now, then in zip(['native', 'reader'], current, previous, strict=True):
        delta = np.abs(now[1]-then[1])
        values[label+'.'+key] = delta.max()
        values[label+'.'+key+'Area'] = np.count_nonzero(delta.max(axis=2)>16)
        if phase == 'reopened':
            values[label+'.reopenBare'] = np.abs(now[0]-then[0]).max()
    return values


def inspect(root, poses, page, new_page):
    assert poses['original'] == poses['source']
    assert poses['packed'] == poses['reopened']
    # Compare each Studio PNG pair against that version's actual UVs and clip.
    phases = [('original','source'), ('weighted','weighted'), ('edited','edited'), ('reopened','packed')]
    tile, merged = premultiplied(page), premultiplied(new_page)
    maxima, peaks, windows = {}, {}, {}
    for row in range(len(GROUPS)*len(TIMES)):
        i, j = divmod(row, len(TIMES))
        name, skin = GROUPS[i]
        time = TIMES[j]
        previous = None
        for phase, key in phases:
            frame = poses[key][row]
            assert (frame['name'],frame['skin'],frame['t']) == (name,skin,time)
            window = tuple(frame['window'])
            if window not in windows:
                windows[window] = coverage(window)
            src = merged if key == 'packed' else tile
            bare = raster(frame['bare'], src)
            hard = raster(frame['clipped'], src)
            ink, visible = native_pair(root, phase, i, j)
            values = measure(ink, visible, bare, hard, *windows[window])
            current = ((ink, visible), (bare, hard))
            if previous:
                values.update(changes(phase, (name,skin)==('ripple','special'), current, previous))
            previous = current
            for field, value in values.items():
                if field not in maxima or value>maxima[field]:
                    peaks[field] = [phase, name, skin, time]
                    maxima[field] = float(value)
    anchors = ['bare.peak','hard.peak','area8.peak','native.editedArea']
    return {'metrics':maxima, 'peaks':{k:peaks[k] for k in anchors}}


def check_results(m):
    # Mean and peak channel differences are in 8-bit premultiplied units.
    # A changed pose cannot pass solely by agreeing on transparent pixels.
    for kind in ['native', 'reader']:
        assert m[kind+'.unchanged'] == 0, m
        assert m[kind+'.weightedArea'] > 100 and m[kind+'.editedArea'] > 100, m
        assert m[kind+'.reopened'] <= 1.1 and m[kind+'.reopenBare'] <= 1.1, m
    assert m['leak'] == 0 and m['inside'] == 0, m
    assert m['hard.mean'] < 3 and m['hard.alphaRel'] < .01, m
    assert m['bare.peak'] < 32 and m['area8.peak'] < 40, m
    for mode in ['bare','area8']:
        assert m[mode+'.mean'] < 1 and m[mode+'.alphaRel'] < .005, m


def check_tiles(payload, tiles):
    peak = 0
    for name, expected in tiles.items():
        def tile(phase):
            source = payload[phase]['model']['resources'][f'spine.{name}.png']
            return image(base64.b64decode(source['data']))
        np.testing.assert_array_equal(tile('original'), expected)
        packed = tile('reopened')
        np.testing.assert_array_equal(packed[:,:,3], expected[:,:,3])
        diff = np.max(np.abs(premultiplied(packed)-premultiplied(expected)))
        peak = max(peak, float(diff))
    assert peak <= 1
    return peak


def filters(page, root, payload, poses, atlas):
    # Specific aperture and silhouette texels on an axis-aligned face.
    rows = []
    for skin, texture, t, x, y in [('special','gold',.222,202,147), ('default','blue',.875,123,108)]:
        i, j = GROUPS.index(('ripple', skin)), TIMES.index(t)
        frame = poses['source'][i*len(TIMES)+j]
        direct = filter_probe(page, payload['original']['model'], frame, texture, x, y)
        actual = int(image(shot(root,'original',i,j,False).read_bytes())[y,x,3])
        ideal = float(raster(frame['bare'], premultiplied(atlas))[y,x,3])
        assert abs(actual-direct['svg'])<=1, (actual, direct)
        rows.append(dict(texture=texture, t=t, xy=[x,y], studio=actual, ideal=ideal, **direct))
    return rows


def write_sheet(root, edited, page, path):
    rows = []
    poses = [('swing','default',.4), ('swing','jade',.5), ('ripple','special',.625)]
    for name, skin, time in poses:
        group, j = GROUPS.index((name,skin)), TIMES.index(time)
        def pair(phase):
            return native_pair(root, phase, group, j)
        row = edited[group*len(TIMES)+j]
        rows.append(proof_row(row, premultiplied(page), pair('original')[1], *pair('edited'), pair('reopened')[1]))
    body = Image.fromarray(np.vstack(rows))
    left, top = 164, 42
    sheet = Image.new('RGB', (body.width+left, body.height+top), '#0d1420')
    sheet.paste(body, (left, top))
    draw = ImageDraw.Draw(sheet)
    try:
        font = ImageFont.truetype('msyh.ttc', 16)
        labels = ['原稿', '编辑后无遮罩', '编辑后有遮罩', '三角形硬裁剪', '8×8 覆盖率', '打包重开', '分量差 ×8']
    except OSError:
        font = ImageFont.load_default()
        labels = ['Original', 'No mask', 'Edited', 'Hard clip', '8x8 coverage', 'Reopened', 'Diff x8']
    for col, label in enumerate(labels):
        x = left+(col+.5)*body.width/len(labels)
        draw.text((x-draw.textlength(label, font=font)/2, 10), label, '#eeeff6', font=font)
    for i, (name, skin, time) in enumerate(poses):
        y = top+(i+.5)*body.height/len(poses)
        draw.text((16, y-30), name+' / '+skin, '#eeeff6', font=font)
        draw.text((16, y), f'{time:g} s', '#8fd0eb', font=font)
    with path.open('xb') as target:
        sheet.save(target, format='PNG')


def run(root, readers, proof):
    atlas, pixels, tiles = make_atlas(root)
    payload = call({'atlas':str(atlas)})
    with sync_playwright() as api, browser_for(api) as browser:
        page = studio_page(browser, root, payload['edited']['model'])
        packed, merged, packed_pixels = export_bundle(page, root)
        payload.update(call(dict(atlas=str(merged), packed=packed)))
        tile_error = check_tiles(payload, tiles)
        capture(page, root, payload)
        page.goto('about:blank')
        first = read_frames(payload, atlas, packed, merged, readers[0])
        probes = filters(page, root, payload, first, pixels)
        aperture = aperture_probe(page, root, first)
        page.close()
        version = browser.version
    results = []
    for i, reader in enumerate(readers):
        poses = first if i==0 else read_frames(payload, atlas, packed, merged, reader)
        report = inspect(root, poses, pixels, packed_pixels)
        check_results(report['metrics'])
        results.append(report)
    if proof:
        write_sheet(root, first['edited'], pixels, proof)
    return dict(browser=version, poses=len(first['source']), nativeFrames=len(first['source'])*8,
                times=TIMES, filtering=probes, aperture=aperture, repackedPeak=tile_error, results=results)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('readers', type=Path, nargs='+', help='Trusted local Spine 4.2 IIFE file(s)')
    parser.add_argument('--proof', type=Path, help='New PNG for the seven-column comparison')
    args = parser.parse_args()
    if args.proof and args.proof.exists():
        parser.error('Output already exists: '+str(args.proof))
    with TemporaryDirectory() as tmp:
        print(json.dumps(run(Path(tmp), args.readers, args.proof), indent=2))
