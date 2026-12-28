"""Compare the saved Studio projects from examples/ai-wear.md on one offline page."""
import argparse
import base64
import io
import json
from pathlib import Path
from tempfile import TemporaryDirectory

from PIL import Image, ImageChops, ImageDraw, ImageFont

from ai_proof import difference
from observe import browser_for, open_page, pack, sync_playwright

TIMES = [0, .25, .5, .75]


def frames(page, model, *, stack=None, history=(), times=TIMES):
    # Each run loads its own project. Draw at the authored resolution before
    # comparing every channel, including transparent background and shadows.
    raw = page.evaluate("""async ([m,stack,history,times])=>{
      const {documentSession}=await import('studio/model.mjs');
      const {openExportFrame}=await import('studio/export-frame.mjs');
      const session=documentSession(m??studio.snapshot());
      for(const op of history)session.dispatch({op});
      if(stack)session.dispatch({op:'outfit.use',ids:stack});
      const {model}=session,[,,width,height]=model.view;
      const frame=await openExportFrame(model,{readPixels:true,width,height});
      try{
        const images=[];
        for(const t of times)images.push((await frame.pixels(t)).toDataURL().split(',')[1]);
        return images;
      }finally{frame.close();}
    }""", [model, stack, history, times])
    return [Image.open(io.BytesIO(base64.b64decode(value))).convert('RGBA') for value in raw]


def check_unchanged(label, old, new):
    for time, initial, actual in zip(TIMES, old, new, strict=True):
        peaks = ImageChops.difference(initial, actual).getextrema()
        assert all(high == 0 for _, high in peaks), (label, time, peaks)


def sheet(path, samples):
    w, h = samples[0][0].size
    left, top, gap = 108, 46, 4
    out = Image.new('RGB', (left+len(samples)*(w+gap), top+3*(h+gap)), '#172338')
    draw = ImageDraw.Draw(out)
    try:
        font = ImageFont.truetype('msyh.ttc', 18)
        names = ['钢袖', '翠羽护臂', '赤焰绢袖', '赤焰 · 紫绸改色']
        rows = ['0.25 s', '0.5 s', '0.5 s\n加长披风']
    except OSError:
        font = ImageFont.load_default()
        names = ['Steel','Jade','Scarlet','Violet edit']
        rows = ['0.25 s','0.5 s','0.5 s\n+ Cape']
    for i, label in enumerate(rows):
        draw.text((16, top+i*(h+gap)+h/2-12), label, '#95dbdb', font)
    for i, (name, poses) in enumerate(zip(names, samples, strict=True)):
        x = left+i*(w+gap)
        draw.text((x+(w-draw.textlength(name,font))/2, 10), name, '#ffffff', font)
        for j, pose in enumerate(poses):
            tile = Image.new('RGB', (w,h), '#f7fafc')
            tile.paste(pose, mask=pose.getchannel('A'))
            out.paste(tile, (x,top+j*(h+gap)))
    with path.open('xb') as target:
        out.save(target, format='PNG')


def run(folder, proof):
    def project(name):
        return json.loads((folder/(name+'.json')).read_text(encoding='utf8'))

    steel, red, violet = map(project, ['steel','red','violet'])
    with TemporaryDirectory() as tmp, sync_playwright() as api, browser_for(api) as browser:
        editor = Path(tmp)/'reopen.html'
        pack(folder/'violet.json', editor, 'editor')
        page = open_page(browser, editor, (960,650), False, offline=True)
        variants = [(steel,['frost']), (steel,['frost','jade']),
                    (red,['frost','scarlet']), (violet,['frost','scarlet'])]
        base = frames(page, steel)
        jade = frames(page, steel, stack=variants[1][1])
        scarlet = frames(page, red)
        final = frames(page, violet)
        check_unchanged('reopen', final, frames(page, None))
        check_unchanged('undo', scarlet, frames(page, None, history=['undo']))
        check_unchanged('redo', final, frames(page, None, history=['undo','redo']))
        check_unchanged('steel', base, frames(page, None, stack=variants[0][1]))
        check_unchanged('jade', jade, frames(page, None, stack=variants[1][1]))
        report = {'chrome':browser.version, 'times':TIMES, 'size':base[0].size}
        for name, before, after in [('jade',base,jade), ('scarlet',base,scarlet), ('violet',scarlet,final)]:
            report[name] = [difference(a,b) for a,b in zip(before,after,strict=True)]
            assert min(report[name])>0, report
        samples = []
        for (model, ids), poses in zip(variants, [base,jade,scarlet,final], strict=True):
            cape, = frames(page, model, stack=['crimson',*ids], times=[.5])
            assert difference(poses[2], cape)>0
            samples.append([poses[1],poses[2],cape])
        if proof:
            sheet(proof, samples)
        page.close()
        return report


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('folder',type=Path)
    parser.add_argument('--proof',type=Path)
    args = parser.parse_args()
    if args.proof and args.proof.exists():
        parser.error('Output already exists: '+str(args.proof))
    print(json.dumps(run(args.folder,args.proof)))
