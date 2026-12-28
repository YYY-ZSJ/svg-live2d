"""原画局部显露的黑白底、透明通道及同姿态差异。"""
import base64
import io
from pathlib import Path

import numpy as np
from PIL import Image,ImageDraw,ImageFont

CHANNEL_TOLERANCE=8


def backgrounds(rgba):
    a=rgba.astype(np.int32,copy=False)
    alpha=a[:,:,3:]
    black=(a[:,:,:3]*alpha+127)//255
    return black,black+(255-alpha),alpha


def differences(a,b):
    # Bound the temporary int32 composites to a megapixel, including on a 4K view.
    h,w=a.shape[:2]
    out=np.empty((3,h,w),dtype=np.uint8)
    rows=max(1,(1024*1024)//w)
    for y in range(0,h,rows):
        band=slice(y,y+rows)
        for i,(x,z) in enumerate(zip(backgrounds(a[band]),backgrounds(b[band]))):
            out[i,band]=abs(x-z).max(axis=2)
    return out


def exceeded(delta):
    return int((delta>CHANNEL_TOLERANCE).sum())


def matte_score(a,b):
    black,white,_=differences(a,b)
    channel=np.maximum(black,white)
    return {'max':int(channel.max()),'over2':int((channel>2).sum()),'over8':exceeded(channel)}


def score(a,b,inside=None):
    channels=differences(a,b)
    if inside is not None:channels[:,~inside]=0
    dark,light,alpha=channels
    delta=np.maximum(np.maximum(dark,light),alpha)
    y,x=divmod(int(delta.argmax()),delta.shape[1])
    stats=dict(over8=exceeded(delta),maximum=int(delta[y,x]),
               light=exceeded(light),dark=exceeded(dark),alpha=exceeded(alpha))
    if stats['over8']:stats['maxAt']=[x,y]
    return stats


def read_frames(stage,index):
    data=stage.evaluate('(s,i)=>s.render(i)',index)
    frames={}
    for key,encoded in data.items():
        with Image.open(io.BytesIO(base64.b64decode(encoded))) as png:
            frames[key]=np.asarray(png.convert('RGBA'))
    return frames


def measure(frames):
    before=frames['before']
    row={'changed':score(frames['after'],before)} if 'after' in frames else {}
    if 'reference' in frames:
        row['inputError']=score(before,frames['reference'])
        if 'after' in frames:row['outputError']=score(frames['after'],frames['reference'])
    return row


def marked_map(pixels,marks,size):
    alpha=Image.fromarray(pixels[:,:,3]).resize(size)
    result=alpha.point(lambda v:24+v//3).convert('RGB')
    # A single flagged source pixel must remain visible even on a small proof.
    x=np.arange(size[0])*pixels.shape[1]//size[0]
    y=np.arange(size[1])*pixels.shape[0]//size[1]
    for mask,color in marks:
        rows=np.logical_or.reduceat(mask,y,axis=0)
        blocks=np.logical_or.reduceat(rows,x,axis=1)
        result.paste(color,mask=Image.fromarray(blocks))
    return result


def make_sheet(path,frames,label,preview=False,highlight=False,marks=()):
    # Retain native proof pixels until the final page layout.
    path_font=Path('C:/Windows/Fonts/msyh.ttc')
    if path_font.exists():
        font=ImageFont.truetype(str(path_font),16)
        names={'start':'静止','before':'工程','after':'候选试放' if preview else '重开后','reference':'独立原稿'}
        labels=['白底','黑底','Alpha']
        names.update(current='当前合成',front='前件',back='后件',pair='两件叠合')
        if marks:
            names['reference']='对照工程'
            label+='     红色 透底     橙色 其他绘图     蓝色 覆盖减弱'
    else:
        font=ImageFont.load_default(size=16)
        names={'start':'Rest','before':'Input','after':'Preview' if preview else 'Reopened','reference':'Reference'}
        labels=['White','Black','Alpha']
        names.update(current='Current',front='Front',back='Back',pair='Pair')
        if marks:label+='     Red  Clear     Orange  Other paint     Blue  Fading'
    if highlight:labels.append('差 >8' if path_font.exists() else 'Err >8')
    if marks:labels.append('标记' if path_font.exists() else 'Marks')
    w,h=next(iter(frames.values())).shape[1::-1]
    scale=min(380/w,300/h,1500/(len(frames)*w))
    width,height=max(1,round(scale*w)),max(1,round(scale*h))
    gap=12
    column,row=max(120,width)+gap,max(24,height)+gap
    page=Image.new('RGB',(76+column*len(frames),76+len(labels)*row),'#e4ebf3')
    draw=ImageDraw.Draw(page)
    def text(x,y,value):draw.text((x,y),str(value),font=font,fill='#183543')
    text(12,9,label)
    for i,name in enumerate(labels):
        text(10,67+row*i+height//2-8,name)
    for i,(key,pixels) in enumerate(frames.items()):
        x=76+column*i
        text(x,40,names[key])
        image=Image.fromarray(pixels)
        alpha=image.getchannel('A')
        for j,background in enumerate(('white','black',None)):
            pic=alpha
            if background:
                pic=Image.new('RGB',image.size,background)
                pic.paste(image,mask=alpha)
            page.paste(pic.resize((width,height),Image.Resampling.LANCZOS),(x,70+row*j))
        if highlight or marks:
            overlays=marks
            if highlight and key!='reference':
                overlays=[(np.maximum.reduce(differences(pixels,frames['reference']))>CHANNEL_TOLERANCE,'#ff4138')]
            page.paste(marked_map(pixels,overlays,(width,height)),(x,70+3*row))
    page.save(path,format='PNG')


def residuals(samples):
    key='outputError' if 'outputError' in samples[0] else 'inputError'
    if key not in samples[0]:return None
    errors=[v for v in samples if v[key]['over8']]
    worst=max(samples,key=lambda v:(v[key]['over8'],v[key]['maximum']))
    result=dict(metric=key,frames=len(errors),over8=sum(v[key]['over8'] for v in errors),
                maximum=max(v[key]['maximum'] for v in samples))
    if errors:
        result.update(indices=[v['index'] for v in errors[:8]],
                      worst=dict(index=worst['index'],sample=worst['sample'],**worst[key]))
    return result


def proof_summary(detail):
    brief={k:detail[k] for k in ('view','width','height','mode')}
    brief['peak']=detail['samples'][detail['peak']]
    if 'sheetIndex' in detail:brief['sheetIndex']=detail['sheetIndex']
    if 'changed' in detail['rest']:brief['restMaximum']=detail['rest']['changed']['maximum']
    if error:=residuals(detail['samples']):brief['residual']=error
    return brief


def open_stage(page,reference,saved=None,**options):
    files=[str(f.resolve()) for f in (saved,reference) if f]
    if files:
        page.evaluate("document.body.insertAdjacentHTML('beforeend','<input type=file data-exposure-proof multiple>')")
        page.set_input_files('body > input[data-exposure-proof]',files)
    script=(Path(__file__).parent/'exposure-proof-stage.mjs').read_text(encoding='utf8')
    options.update(saved=bool(saved),reference=bool(reference))
    return page.evaluate_handle('('+script+')',options)


def measure_series(stage,samples,requested,compare):
    if not samples:raise ValueError('请至少提供一个姿态或时刻')
    if requested is not None and not 0<=requested<len(samples):raise ValueError('--sample 超出样本范围，序号从 0 开始')
    start=read_frames(stage,0)
    rows=[]
    best=()
    for i,sample in enumerate(samples):
        frames=read_frames(stage,i+1)
        label=sample['name'] if 'name' in sample else f"{sample['time']:g} s"
        stats,priority=compare(frames,start)
        rows.append(dict(index=i,sample=label,**stats))
        if priority>best:best,peak=priority,i
        if i==(requested if requested is not None else peak):selected=frames
    return start,rows,peak,selected


def compare_frames(frames,start):
    stats=measure(frames)
    if not stats:stats['motion']=score(frames['before'],start['before'])
    delta=stats.get('inputError') or stats.get('changed') or stats['motion']
    return stats,(delta['over8'],delta['maximum'])


def proof(page,report,saved,reference,view,width,sheet,requested):
    stage=open_stage(page,reference,saved,report=report,view=view,width=width)
    settings=stage.evaluate('s=>({view:s.view,width:s.width,height:s.height})')
    start,rows,peak,selected=measure_series(stage,report['samples'],requested,compare_frames)
    settings['mode']='reopened' if saved else 'preview' if 'after' in start else 'original'
    if sheet:
        index=requested if requested is not None else peak
        if len(selected)==1:selected={'start':start['before'],**selected}
        make_sheet(sheet,selected,f"#{index}   "+rows[index]['sample'],not saved,requested is not None and reference is not None)
        settings['sheetIndex']=index
    return dict(**settings,rest=measure(start),peak=peak,samples=rows)
