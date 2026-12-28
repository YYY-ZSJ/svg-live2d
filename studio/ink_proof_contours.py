"""Optional coverage-preserving contour proof for one native paint layer."""
import cv2
import numpy as np
from PIL import Image


# Two material samples per output pixel. Edge moments are integrated on four
# positions per pixel, over a wider span than the two neighbouring centre samples.
MATERIAL_SCALE=2
EDGE_SCALE=4
BAND_ROWS=128
MARGIN=3
RIDGE_WEIGHT=8
AXIS_POWER=16


def _orientation(alpha):
    # Keep the directions attached to the source, including in rotated poses.
    smooth=cv2.GaussianBlur(alpha,(0,0),MATERIAL_SCALE,borderType=cv2.BORDER_CONSTANT)
    dx=cv2.Sobel(smooth,-1,1,0)
    dy=cv2.Sobel(smooth,-1,0,1)
    return abs(dx*dx-dy*dy)/np.maximum(1,dx*dx+dy*dy)


def _adjoint(rows):
    # Normalised transpose of 2x bilinear interpolation at pixel centres.
    a,b=rows[::2],rows[1::2]
    out=.375*(a+b)
    out[:-1]+=.125*a[1:]
    out[1:]+=.125*b[:-1]
    out[0]+=.125*a[0]
    out[-1]+=.125*b[-1]
    return out


def _project(values):
    return _adjoint(_adjoint(values).T).T


def _extrema(alpha,peak):
    # A thin bright mark and a gap between marks have opposite signs. Only
    # a local peak or valley across two opposing neighbours receives a weight.
    h,w=alpha.shape
    padded=np.pad(alpha,MATERIAL_SCALE,mode='edge')
    def neighbour(i,j):
        y,x=MATERIAL_SCALE*(1+i),MATERIAL_SCALE*(1+j)
        return padded[y:y+h,x:x+w]
    ridge=np.zeros_like(alpha)
    for i,j in ((0,1),(1,0),(1,1),(1,-1)):
        a=alpha-neighbour(i,j)
        b=alpha-neighbour(-i,-j)
        ridge=np.maximum(ridge,np.maximum(np.minimum(a,b),np.minimum(-a,-b)))
    return ridge/peak


def _monotone_edge(low,fine):
    # For a monotone transition a -> b use the centroid under |d(alpha^2)|.
    # Both position and mean alpha are analytic on a piecewise linear ramp.
    # Fine samples run from -7/8 to 15/8 relative to the left pixel centre.
    centre=(fine[:,1::4]+fine[:,2::4])*.5
    rows=np.pad(centre,((2,8),(0,0)),mode='edge')
    a,b=rows[:-11:4],rows[11::4]
    area=np.zeros_like(a)
    travel=np.zeros_like(a)
    for i in range(11):
        u=rows[i:i+4*len(a):4]
        v=rows[i+1:i+1+4*len(a):4]
        area+=(u*u+u*v+v*v)/12
        travel+=abs(v-u)
    denom=b*b-a*a
    denom[denom==0]=1
    t=(1.875*b*b+.875*a*a-area)/denom
    level=(2/3)*(b**3-a**3)/denom
    valid=(t>=0)&(t<1)&(travel>0)&(abs(b-a)==travel)
    valid[-1]=False
    t=np.clip(t,0,1)
    left,right=low,np.roll(low,-1,axis=0)
    lo,hi=np.minimum(a,b),np.maximum(a,b)
    residual=level-(1-t)*left-t*right
    u=np.clip(left+residual*(1-t)/((1-t)**2+t**2),lo,hi)
    v=np.clip((level-(1-t)*u)/np.maximum(t,1e-7),lo,hi)
    u=np.clip((level-t*v)/np.maximum(1-t,1e-7),lo,hi)
    weight=np.where(valid,travel**4,0)
    return weight*(u-left)+np.roll(weight*(v-right),1,axis=0),weight+np.roll(weight,1,axis=0)


def _edge_change(low,fine,peak):
    dy,wy=_monotone_edge(low,fine)
    dx,wx=_monotone_edge(low.T,fine.T)
    support=wy+wx.T
    change=(dy+dx.T)/np.maximum(support,1e-8)
    return change,np.minimum(1,support/peak**4)


def _quantize(values,baseline,peak):
    # Spend the integer rounding residual on already partially covered pixels.
    minimum=(baseline>=1).astype(np.uint8)
    mass=round(baseline.sum(dtype=np.float64))
    adjustable=(baseline>0)&(baseline<peak)
    for candidate in (values,baseline):
        pixels=np.maximum(minimum,np.rint(candidate).astype(np.uint8))
        residual=mass-int(pixels.sum())
        if not residual:return pixels
        direction=1 if residual>0 else -1
        allowed=adjustable&((pixels<peak) if residual>0 else (pixels>minimum))
        indices=np.flatnonzero(allowed)
        if abs(residual)>len(indices):continue
        scores=(candidate.ravel()[indices]-pixels.ravel()[indices])*direction
        take=indices[np.argsort(-scores,kind='stable')[:abs(residual)]]
        pixels.flat[take]=pixels.flat[take].astype(np.int16)+direction
        return pixels
    raise ValueError('无法在原有笔触范围内保持整数透明量')


def _balance(low,alpha,peak,mobility):
    alpha[low==0]=0
    alpha[low==peak]=peak
    mobile=alpha*(1-alpha/peak)*mobility
    available=mobile.sum(dtype=np.float64)
    if not available:return _quantize(low,low,peak)
    adjusted=alpha+(low-alpha).sum(dtype=np.float64)*mobile/available
    return _quantize(np.clip(adjusted,0,peak),low,peak)


def _restore(low,paint,peak,axis,delta,density):
    ridge=_extrema(paint,peak)
    def error(alpha):
        return paint-cv2.resize(alpha,paint.shape[::-1],interpolation=cv2.INTER_LINEAR)
    initial=error(low)
    weights=RIDGE_WEIGHT*ridge**4
    divisor=_project(weights)+1
    first=np.clip(low+_project(weights*initial)/divisor,0,peak)
    alpha=np.clip(first+_project(weights*error(first))/divisor,0,peak)
    neighbours=cv2.resize(ridge,low.shape[::-1],interpolation=cv2.INTER_AREA)
    free=np.clip(1-RIDGE_WEIGHT*cv2.dilate(neighbours,np.ones((3,3),np.uint8)),0,1)
    # The bilinear lattice has strongest phase errors near axis-aligned edges.
    weight=free*density*axis**AXIS_POWER
    adjusted=np.clip(alpha+weight*delta,0,peak)
    return _balance(low,adjusted,peak,(1-weight)*free/divisor)


class ContourProof:
    def __init__(self,material):
        self.material=material
        self.direction=_orientation(material.paint[:,:,3])
        self.peak=material.peak

    def _edges(self,points,low):
        h,w=low.shape
        delta=np.empty_like(low)
        strength=np.empty_like(low)
        for first in range(0,h,BAND_ROWS):
            last=min(h,first+BAND_ROWS)
            top,bottom=max(0,first-MARGIN),min(h,last+MARGIN)
            size=(EDGE_SCALE*w,EDGE_SCALE*(bottom-top))
            image=self.material.draw(EDGE_SCALE*(points-[0,top]),size)
            fine=np.asarray(image.getchannel('A'),np.float32)
            d,s=_edge_change(low[top:bottom],fine,self.peak)
            delta[first:last]=d[first-top:last-top]
            strength[first:last]=s[first-top:last-top]
        return delta,strength

    def draw(self,pixels,size):
        points=np.asarray(pixels)
        image=self.material.draw(points*MATERIAL_SCALE,tuple(v*MATERIAL_SCALE for v in size))
        result=Image.new('RGBA',size)
        box=image.getchannel('A').getbbox()
        if not box:return result
        x,y=np.maximum(0,np.array(box[:2])//2-MARGIN)
        w,h=np.minimum(size,(np.array(box[2:])+1)//2+MARGIN)-[x,y]
        region=(int(w),int(h))
        rgba=np.asarray(image.crop((2*x,2*y,2*(x+w),2*(y+h))),np.float32)
        paint=rgba[:,:,3]
        low=cv2.resize(paint,region,interpolation=cv2.INTER_AREA)
        offset=points-[x,y]
        axis=self.material.map_field(self.direction,offset,region)
        alpha=_restore(low,paint,self.peak,axis,*self._edges(offset,low))
        # Only redistribute alpha. Each output colour comes from the premultiplied
        # colour of its own material footprint, including translucent boundaries.
        rgb=cv2.resize(rgba[:,:,:3]*paint[:,:,None],region,interpolation=cv2.INTER_AREA)
        colour=rgb/np.maximum(.25,low[:,:,None])
        colour[alpha==0]=0
        out=np.dstack([np.rint(colour).astype(np.uint8),alpha])
        result.paste(Image.fromarray(out),(int(x),int(y)))
        return result
