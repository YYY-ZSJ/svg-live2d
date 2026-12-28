"""The rest drawing and its selected layers, in find result order."""
import base64
import io
import json
import math
import sys
from functools import lru_cache
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

from ai_matte import on_paper, papers
from vision_capture import source_page

# Keep all siblings in layout, including those defining an objectBoundingBox.
# Select their rendered occurrences from the root, not copies inside a <use>.
PREPARE = """async ()=>{
    const root=document.documentElement;
    root.pauseAnimations();
    root.setCurrentTime(0);
    for(const a of document.getAnimations()){a.pause();a.currentTime=0;}
    await document.fonts.ready;
    const sheet=new CSSStyleSheet();
    document.adoptedStyleSheets=[...document.adoptedStyleSheets,sheet];
    const rendered='g,svg,a,switch,path,circle,ellipse,rect,polygon,polyline,line,image,use,text,foreignObject';
    window.only=({id,parent,at,tag})=>{
        let el=parent===true?root:document.getElementById(parent??id);
        if(at)for(const i of at)el=el?.children[i];
        if(!el||tag&&tag!==el.localName)throw Error('原画元素位置不一致 '+(id??tag));
        const indices=[];
        for(let p=el;p!==root;p=p.parentElement)
            indices.unshift(Array.prototype.indexOf.call(p.parentElement.children,p)+1);
        let path=':root',excluded=[];
        for(const i of indices){
            excluded.push(path+' > :is('+rendered+'):not(:nth-child('+i+'))');
            path+=' > :nth-child('+i+')';
        }
        const mask=excluded.join(',');
        sheet.replaceSync(mask?mask+'{opacity:0!important;transition:none!important}':'');
        if(mask&&[...document.querySelectorAll(mask)].some(p=>getComputedStyle(p).opacity!=='0'))
            throw Error('样式阻止独显 '+(id??tag));
        return el.localName;
    };
}"""

GAP = 8
HEADER = 34
PADDING = 12
LOCATOR_WIDTH = 46
INK = '#182838'
MINT = '#8ee1cd'


def capture(client, box=None, scale=1):
    opts = {'format':'png'}
    if box:
        l,t,r,b = box
        opts.update(captureBeyondViewport=True, clip=dict(x=l,y=t,width=r-l,height=b-t,scale=scale))
    data = client.send('Page.captureScreenshot', opts)['data']
    return Image.open(io.BytesIO(base64.b64decode(data))).convert('RGBA')


def detail(client, side):
    image = capture(client)
    box = image.getchannel('A').getbbox()
    if not box:
        return None, None
    l,t,r,b = box
    # Request a fresh vector raster for a small part. Keep the original SVG
    # viewport, so percentage lengths and gradients still resolve in context.
    ratio = min(16, math.ceil(2*side/max(r-l,b-t)))
    return (capture(client,box,ratio) if ratio>1 else image.crop(box)), box


def layout(count):
    if count == 1:
        return 2, 1, 1, 328
    cells = count+4
    cols = math.ceil(math.sqrt(cells))
    rows = math.ceil(cells/cols)
    if (cols+1)*(rows-1) >= cells:
        cols,rows = cols+1,rows-1
    size = 232 if count <= 12 else 196 if count <= 24 else 178
    return cols, rows, 2, size


def fit(image, width, height):
    # A long horizontal or vertical hairline still needs at least one pixel.
    scale = min(width/image.width, height/image.height)
    return image.resize(tuple(max(1,round(n*scale)) for n in image.size), Image.Resampling.LANCZOS)


def locator(sheet, original, box, right, top):
    thumb = fit(original, LOCATOR_WIDTH, HEADER-6)
    x, y = right-thumb.width-6, top+(HEADER-thumb.height)//2
    sheet.paste(thumb, (x, y))
    area = [offset+round(n*factor) for n, offset, factor in
            zip(box, [x,y]*2, [thumb.width/original.width,thumb.height/original.height]*2)]
    ImageDraw.Draw(sheet).rectangle(area, outline='#ff5e39')


@lru_cache(maxsize=1)
def cjk_font():
    for name in ('msyh.ttc','NotoSansCJK-Regular.ttc','PingFang.ttc'):
        try:
            return ImageFont.truetype(name,14)
        except OSError:
            pass


def heading(label, tag, batch):
    if not label.isprintable():
        return tag,None
    if label.isascii():
        return label,None
    font = cjk_font() if batch else None
    if font:
        missing = bytes(font.getmask('\uffff'))
        if all(bytes(font.getmask(c))!=missing for c in set(label[:48])):
            return label,font
    return tag,None


def panel(sheet, xy, size, title, image, background, *, original=None, box=None, index=None, font=None):
    x, y = xy
    draw = ImageDraw.Draw(sheet)
    draw.rectangle((x, y, x+size-1, y+HEADER-1), fill=INK)
    inset = PADDING
    room = size-2*inset
    if index is not None:
        digits, number_font = f'{index:02}', ImageFont.load_default(size=16)
        draw.text((x+9,y+8), digits, fill=MINT, font=number_font)
        inset = max(36,math.ceil(draw.textlength(digits,font=number_font))+16)
        room = size-inset-LOCATOR_WIDTH-2*PADDING-1
    font = font or ImageFont.load_default(size=14)
    if len(title)>48 or draw.textlength(title, font=font)>room:
        title = title[:48]
        while title and draw.textlength(title+'...', font=font)>room:
            title = title[:-1]
        title += '...'
    draw.text((x+inset,y+9), title, fill='white', font=font)
    tile = background.copy()
    if image is not None:
        if index is not None:
            locator(sheet, original, box, x+size, y)
        content = fit(image, tile.width-2*PADDING, tile.height-2*PADDING)
        offset = ((tile.width-content.width)//2,(tile.height-content.height)//2)
        tile.paste(content, offset, content)
    else:
        ImageDraw.Draw(tile).text((tile.width//2,tile.height//2), 'NO INK IN VIEW',
                                  fill=INK, font=font, anchor='mm')
    sheet.paste(tile, (x, y+HEADER))
    return title


def source_images(page):
    page.evaluate(PREPARE)
    client = page.context.new_cdp_session(page)
    client.send('Emulation.setDefaultBackgroundColorOverride', {'color':dict(r=0,g=0,b=0,a=0)})
    full = capture(client)
    original = on_paper(full, Image.new('RGB', full.size, '#f5f7fa'))
    return client,full,original


def make_sheet(page, source, layers, view, start=None):
    client,full,original = source
    cols, rows, span, size = layout(len(layers))
    stride = size+GAP
    sheet = Image.new('RGB', (cols*stride+GAP,rows*stride+GAP), '#f7f9fb')
    side = span*stride-GAP
    paper = papers('checker', (side,side-HEADER))[0][1]
    paper = Image.blend(paper, Image.new('RGB',paper.size,'#e0e7ed'), .55)
    panel(sheet, (GAP,GAP), side, 'SVG    '+('  '.join(map(str,view))), full, paper)
    tile = paper.crop((0,0,size,size-HEADER))
    cells = ((c*stride+GAP,r*stride+GAP) for r in range(rows) for c in range(cols)
             if r >= span or c >= span)
    labels = []
    for i, layer in enumerate(layers,start=start or 0):
        tag = page.evaluate('only',layer)
        label = layer.get('id') or tag
        if start is not None and 'at' in layer:
            label = json.dumps(layer['at'],separators=(',',':'))+' '+tag
        title,font = heading(label,tag,start is not None)
        image, box = detail(client,size)
        shown = panel(sheet, next(cells), size, title, image, tile,
                      original=original, box=box, index=i, font=font)
        if shown!=label:
            labels.append([i,label])
    return sheet,labels


def run(project, output, request):
    view = json.loads(project.read_bytes())['view']
    query = json.loads(request.read_bytes())
    with source_page(project,view,1200,offline=True,white_background=False) as (page,_,_):
        source = source_images(page)
        if isinstance(query,list):
            sheet,_ = make_sheet(page,source,query,view)
            sheet.save(output,format='PNG')
            return
        results = []
        for job in query['pages']:
            sheet,labels = make_sheet(page,source,view=view,**job)
            png = io.BytesIO()
            sheet.save(png,format='PNG')
            results.append(dict(png=base64.b64encode(png.getvalue()).decode('ascii'),labels=labels))
        output.write_text(json.dumps(results),encoding='utf8')


if __name__=='__main__':
    run(*map(Path,sys.argv[1:]))
