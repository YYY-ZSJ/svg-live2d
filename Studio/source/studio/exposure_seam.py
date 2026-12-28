"""以同一块材料为参照，复查两个指定部件交界的真实像素覆盖。"""
import numpy as np
from exposure_proof import CHANNEL_TOLERANCE,make_sheet,measure_series,open_stage,residuals,score

# Match the exposure grid's cleared-alpha cutoff and the image proof's visible difference.
CLEAR=4


def coverage(frames,base):
    inside=base['mask'][:,:,3]>0
    alpha=frames['pair'][:,:,3]
    drop=base['pair'][:,:,3].astype(np.int16)-alpha
    empty=inside&(alpha<=CLEAR)
    opened=empty&(base['pair'][:,:,3]>CLEAR)
    through=opened&(frames['before'][:,:,3]<=CLEAR)
    thinner=inside&(alpha>CLEAR)&(drop>CHANNEL_TOLERANCE)
    return inside,empty,opened,through,thinner,drop


def compare(frames,base,grid):
    inside,empty,opened,through,thinner,drop=coverage(frames,base)
    front=inside&(frames['front'][:,:,3]>CLEAR)
    back=inside&(frames['back'][:,:,3]>CLEAR)
    row=dict(frontInk=int(front.sum()),backInk=int(back.sum()),overlap=int((front&back).sum()),
             empty=int(empty.sum()),opened=int(opened.sum()),transparent=int(through.sum()),
             otherPaint=int((opened&~through).sum()),thinner=int(thinner.sum()),
             maxDrop=int(drop[inside].max(initial=0)))
    if row['opened']:
        y,x=divmod(int(opened.argmax()),opened.shape[1])
        row['firstLocal']=[round(grid[key]+(v+.5)*grid['unitsPerPixel'],5) for key,v in [('x',x),('y',y)]]
    if 'reference' in frames:row['inputError']=score(frames['before'],frames['reference'],inside)
    return row,(row['opened'],row['transparent'],row['thinner'],row['maxDrop'])


def seam_sheet(path,base,chosen,label):
    _,_,opened,through,thinner,_=coverage(chosen,base)
    marks=[(thinner,'#07cee5'),(opened&~through,'#ffac16'),(through,'#ff4138')]
    images=dict(start=base['before'],current=chosen['before'],front=chosen['front'],back=chosen['back'],pair=chosen['pair'])
    if 'reference' in chosen:images['reference']=chosen['reference']
    make_sheet(path,images,label,marks=marks)


def inspect_seam(page,rule,args,sheet):
    if args.width:rule=dict(rule,resolution=args.width)
    stage=open_stage(page,args.reference,seam=rule)
    report=stage.evaluate('s=>s.data')
    grid=report['grid']
    def count(frames,base):return compare(frames,base,grid)
    base,rows,peak,chosen=measure_series(stage,report['samples'],args.sample,count)
    area=int((base['mask'][:,:,3]>0).sum())
    if not area:raise ValueError('接缝范围没有采样点，请调整区域或提高分辨率')
    report.update(kind='seam',rest=count(base,base)[0],samples=rows,peak=peak,cells=area)
    brief=dict(ok=True,mode='seam',front=rule['front'],back=rule['back'],sourceRevision=report['sourceRevision'],
               cells=area,samples=len(rows),startEmpty=report['rest']['empty'],peak=rows[peak],
               openedFrames=sum(r['opened']>0 for r in rows))
    if error:=residuals(rows):brief['residual']=error
    if args.sheet:
        index=args.sample if args.sample is not None else peak
        seam_sheet(sheet,base,chosen,f"#{index}   "+rows[index]['sample'])
        report['sheetIndex']=brief['sheetIndex']=index
    return report,brief
