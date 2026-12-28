"""反光底色按渐变绘制，原画的硬边、墨线与亮线用连续的贝塞尔轮廓补回。"""
from xml.etree import ElementTree as ET
import contourpy
import cv2
import numpy as np

from surface_gradients import light_field, number

LUMA = np.array([.27, .54, .19], dtype='float32')
DETAIL_LEVELS = (.055, .14, .26, .42, .60, .78, .92, 1.01)


def contour_path(contour,origin,tolerance):
    points=cv2.approxPolyDP(contour.astype('float32'),tolerance,True).reshape(-1,2)
    if len(points)<3:
        return ''
    points=points+origin
    prev=np.roll(points,1,axis=0)
    following=np.roll(points,-1,axis=0)
    direction=following-prev
    direction/=np.maximum(np.linalg.norm(direction,axis=1)[:,None],.01)
    incoming=points-prev
    outgoing=following-points
    before=np.linalg.norm(incoming,axis=1);after=np.linalg.norm(outgoing,axis=1)
    turn=(incoming*outgoing).sum(axis=1)/np.maximum(before*after,.01)
    length=np.minimum(before,after)*np.clip((turn+.1)*.30,0,.30)
    handles=direction*length[:,None]
    def point(p):
        return f'{p[0]:.1f} {p[1]:.1f}'.replace('.0 ',' ').removesuffix('.0')
    result=['M'+point(points[0])]
    for i in range(len(points)):
        j=(i+1)%len(points)
        if length[i]<.13 and length[j]<.13:
            result.append('L'+point(points[j]))
        else:
            result.append('C'+point(points[i]+handles[i])+' '+point(points[j]-handles[j])+' '+point(points[j]))
    return ''.join(result)+'Z'


def silhouette(field,threshold,origin,tolerance=.4,min_area=2):
    gen=contourpy.contour_generator(z=np.pad(field,1),fill_type='OuterOffset')
    polygons,offsets=gen.filled(threshold,1.e6)
    data=[]
    for polygon,edges in zip(polygons,offsets):
        for start,end in zip(edges,edges[1:]):
            ring=polygon[start:end-1]
            if len(ring)<3 or cv2.contourArea(ring.astype('float32'))<min_area:
                continue
            data.append(contour_path(ring,origin-.5,tolerance))
    return ''.join(data)


def add_reflections(surface, defs, field, area, key, origin, spacing):
    shape = silhouette(area.astype('float32'), .5, origin, .36, 1)
    if not shape:
        raise ValueError('可采色的区域太细，请沿原画的亮线或墨线直接画路径。')
    fill, predicted = light_field(defs, key, field, area, origin, spacing,
                                  sigma=.24 * spacing, tolerance=1.7)
    attrs = {'fill-rule':'evenodd', 'stroke':'none'}
    ET.SubElement(surface, 'path', d=shape, fill=fill, **attrs, **{'data-paint-stage':'wash'})
    actual = field @ LUMA
    base = predicted @ LUMA
    weights = [((base-actual) / np.maximum(base, 1), '#000000'),
               ((actual-base) / np.maximum(255-base, 1), '#ffffff')]
    for intensity, color in weights:
        residual = np.clip(intensity, 0, 1) * area
        previous = 0
        for low, high in zip(DETAIL_LEVELS, DETAIL_LEVELS[1:]):
            target = (low+high) / 2
            d = silhouette(residual, low, origin, .24 if spacing < 3 else .34, 1)
            if d:
                opacity = (target-previous) / (1-previous)
                ET.SubElement(surface, 'path', d=d, fill=color, opacity=number(opacity),
                              **attrs, **{'data-paint-stage':'detail'})
                previous = target
