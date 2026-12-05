"""Estimate a hanging section's two terminals from paint inside its declared motion window."""
import numpy as np

MIN_SECTION_PIXELS=6
MIN_SLENDERNESS=1.35
END_FRACTION=.12


def section_center(along,across,band,near,step):
    t,n=along[band],across[band]
    if len(n)<MIN_SECTION_PIXELS:return None
    ordered=np.sort(n);cuts=np.flatnonzero(np.diff(ordered)>max(2*step,float(np.ptp(across))*.15))+1
    runs=np.split(ordered,cuts);top=max(runs,key=len)
    if len(top)<.8*len(n):return None
    return np.array([t.min() if near else t.max(),np.median(top)])


def visible_axis(pixels,shape,view,region,direction=(0,1)):
    """region = left,top,right,bottom in rest-SVG units; direction points from root to tip."""
    roi=np.array(region,dtype=float);vector=np.array(direction,dtype=float);length=np.linalg.norm(vector)
    if roi.shape!=(4,) or not np.isfinite(roi).all() or np.any(roi[2:]<=roi[:2]):raise ValueError('动作范围需要有效的左、上、右、下静止 SVG 坐标')
    if vector.shape!=(2,) or not np.isfinite(length) or length==0:raise ValueError('请指定非零的发根至发梢方向')
    request={'region':roi.tolist(),'direction':vector.tolist(),'space':'svg-rest-user'}
    def refused(reason):return {**request,'axis':None,'reason':reason}
    if pixels is None:return refused('源绘图没有可见像素')
    h,w=shape;y,x=np.unravel_index(pixels,shape)
    xy=np.column_stack((view[0]+(x+.5)*view[2]/w,view[1]+(y+.5)*view[3]/h))
    xy=xy[np.all((xy>=roi[:2])&(xy<roi[2:]),axis=1)]
    if len(xy)<2*MIN_SECTION_PIXELS:return refused('动作范围内缺少可见绘图')
    forward=vector/length;normal=np.array([-forward[1],forward[0]]);basis=np.stack((forward,normal))
    along,across=(xy@basis.T).T;span=float(np.ptp(along));step=max(view[2]/w,view[3]/h)
    if span<MIN_SLENDERNESS*max(step,float(np.ptp(across))):return refused('可见段过宽，指定方向无法区分根与梢')
    width=max(step,span*END_FRACTION)
    root=section_center(along,across,along<=along.min()+width,True,step)
    tip=section_center(along,across,along>=along.max()-width,False,step)
    if root is None or tip is None:return refused('截面采样不足或分成多束')
    return {**request,'pixels':len(xy),'axis':{'root':(root@basis).round(4).tolist(),'tip':(tip@basis).round(4).tolist(),
            'basis':'visible-motion-window-terminal-sections'},'reason':'使用动作范围内可见绘图的根端和梢端截面'}
