"""Project a premultiplied rest-paint sample through the actual triangles of a Studio pose."""
import cv2
import numpy as np
from PIL import Image


# The cubic reconstruction kernel touches the two nearest samples on each side.
SUPPORT=2
# Remap vectors use one OpenCV row per active pixel, below its signed-short limit.
MAX_TILE=128


def _tiles(points,size,corners=None):
    """Yield pixel centres in a triangle, together with their barycentric coordinates."""
    low=np.maximum(np.ceil(points.min(0)-.5).astype(int),0)
    high=np.minimum(np.floor(points.max(0)-.5).astype(int)+1,size)
    if corners is not None:
        low=np.maximum(low,np.floor(corners.min(0)).astype(int))
        high=np.minimum(high,np.ceil(corners.max(0)).astype(int))
    if np.any(low>=high):return
    a,b,c=points
    inv=np.linalg.inv(np.stack((b-a,c-a),axis=1))
    for top in range(low[1],high[1],MAX_TILE):
        dy=np.arange(top,min(top+MAX_TILE,high[1]))[:,None]+.5-a[1]
        for left in range(low[0],high[0],MAX_TILE):
            dx=np.arange(left,min(left+MAX_TILE,high[0]))+.5-a[0]
            u=inv[0,0]*dx+inv[0,1]*dy
            v=inv[1,0]*dx+inv[1,1]*dy
            inside=(u>=-1e-9)&(v>=-1e-9)&(u+v<=1+1e-9)
            if inside.any():yield left,top,inside,u,v


def _reconstruct(paint,xy,x,y):
    """Filter premultiplied colours and constrain ringing at alpha transitions."""
    filtered=cv2.remap(paint,xy[:,None,:],None,cv2.INTER_CUBIC,borderMode=cv2.BORDER_CONSTANT)[:,0]
    # A negative lobe alone must neither draw a halo into clear pixels nor exceed
    # the opacity of a translucent stroke. Use the local bilinear footprint as bounds.
    alpha=paint[:,:,3]
    corners=(alpha[y,x],alpha[y+1,x],alpha[y,x+1],alpha[y+1,x+1])
    a=filtered[:,3]
    output=np.zeros(filtered.shape,dtype=np.uint8)
    output[:,3]=np.rint(np.clip(a,np.minimum.reduce(corners),np.maximum.reduce(corners)))
    valid=(output[:,3]>0)&(a>0)
    rgb=filtered[valid,:3]*255/a[valid,None]
    output[valid,:3]=np.rint(rgb.clip(0,255))
    return output


class MaterialProof:
    def __init__(self,texture,uv,triangles):
        rgba=np.asarray(texture.convert('RGBA'))
        x,y,w,h=cv2.boundingRect(rgba[:,:,3])
        if not w:raise ValueError('所选原画没有可见笔触')
        self.paint=np.pad(rgba[y:y+h,x:x+w],((SUPPORT,SUPPORT),(SUPPORT,SUPPORT),(0,0))).astype(np.float32)
        self.peak=int(self.paint[:,:,3].max())
        self.paint[:,:,:3]*=self.paint[:,:,3:]/255
        self.support=cv2.dilate(self.paint[:,:,3],np.ones((2,2),np.uint8),anchor=(0,0))>0
        self.uv=np.asarray(uv)-[x-SUPPORT,y-SUPPORT]
        faces=np.asarray(triangles)
        source=self.uv[faces]
        size=self.paint.shape[1::-1]
        active=faces[((source.max(1)>=0)&(source.min(1)<=size)).all(axis=1)]
        self.faces=[]
        outside=self.paint[:,:,3]>0
        for face in active:
            # Restrict large empty triangles to the actual stroke's support.
            uv=self.uv[face]
            i,j=np.maximum(np.floor(uv.min(0)).astype(int)-SUPPORT,0)
            r,b=np.ceil(uv.max(0)).astype(int)+SUPPORT
            x,y,w,h=cv2.boundingRect(self.support[j:b,i:r].astype(np.uint8))
            if not w:continue
            rect=np.array([[0,0],[w,0],[0,h],[w,h]])+[x+i+.5,y+j+.5]
            bary=np.column_stack((rect,np.ones(4)))@np.linalg.inv(np.column_stack((uv,np.ones(3))))
            self.faces.append((face,bary))
            for left,top,inside,*_ in _tiles(uv,size):
                outside[top:top+inside.shape[0],left:left+inside.shape[1]][inside]=False
        self.uncovered=int(outside.sum())
        if self.uncovered==np.count_nonzero(self.paint[:,:,3]):
            raise ValueError('所选笔触位于网格覆盖范围之外')

    def _samples(self,pixels,size):
        points=np.asarray(pixels)
        for face,bounds in self.faces:
            a,b,c=self.uv[face]
            for left,top,inside,u,v in _tiles(points[face],size,bounds@points[face]):
                j,i=inside.nonzero()
                xy=(a-.5+u[j,i,None]*(b-a)+v[j,i,None]*(c-a)).astype(np.float32)
                x,y=np.floor(xy).astype(np.int32).T
                h,w=self.support.shape
                x=np.clip(x,0,w-2)
                y=np.clip(y,0,h-2)
                keep=self.support[y,x]
                if keep.any():
                    yield top+j[keep],left+i[keep],xy[keep],x[keep],y[keep]

    def draw(self,pixels,size):
        frame=np.zeros((*size[::-1],4),np.uint8)
        for rows,cols,xy,x,y in self._samples(pixels,size):
            frame[rows,cols]=_reconstruct(self.paint,xy,x,y)
        return Image.fromarray(frame)

    def map_field(self,field,pixels,size):
        if field.shape!=self.paint.shape[:2]:raise ValueError('原画方向场与材料尺寸不符')
        frame=np.zeros(size[::-1],np.float32)
        for rows,cols,xy,_,_ in self._samples(pixels,size):
            frame[rows,cols]=cv2.remap(field,xy[:,None],None,cv2.INTER_LINEAR)[:,0]
        return frame
