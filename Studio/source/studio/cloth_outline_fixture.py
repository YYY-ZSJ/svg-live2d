"""Remove real curved ink behind a registered holdout without leaving the complete path elsewhere in the input.

Used only when preparing the Purple girl fixture. The solver neither imports this module nor sees the cut.
"""
import numpy as np
from numpy.polynomial import Polynomial
from fontTools.pens.recordingPen import RecordingPen
from fontTools.svgLib.path.parser import parse_path
from fontTools.pens.svgPathPen import SVGPathPen

def split_at(points,t):
    row=np.asarray(points,dtype=float);a,b=[row[0]],[row[-1]]
    while len(row)>1:
        row=(1-t)*row[:-1]+t*row[1:]
        a.append(row[0]);b.append(row[-1])
    return a,b[::-1]

def outside_pieces(points,center,radius):
    p=np.asarray(points)-center
    if len(p)==4:
        coefficients=[p[0],3*(p[1]-p[0]),3*(p[0]-2*p[1]+p[2]),-p[0]+3*p[1]-3*p[2]+p[3]]
    elif len(p)==2:coefficients=[p[0],p[1]-p[0]]
    else:raise ValueError('This frozen outline uses only lines and cubics')
    x,y=(Polynomial(v) for v in np.asarray(coefficients).T);radial=x*x+y*y-radius**2
    cuts=sorted({float(u.real) for u in radial.roots() if abs(u.imag)<1e-8 and 1e-8<u.real<1-1e-8})
    begin=0;remaining=points
    for end in [*cuts,1]:
        piece,remaining=split_at(remaining,(end-begin)/(1-begin))
        if radial((begin+end)*.5)>0:yield piece
        begin=end

def cut_outline(d,cut):
    instructions=RecordingPen();parse_path(d,instructions)
    center=np.array([cut['cx'],cut['cy']]);runs=[];origin=None
    for command,coords in instructions.value:
        if command=='moveTo':
            if origin is not None:raise ValueError('Expected one original contour')
            origin=previous=coords[0];continue
        if command=='closePath':coords=[origin]
        elif command not in ['lineTo','curveTo']:raise ValueError(command)
        points=[previous,*coords];previous=points[-1]
        if all(np.allclose(p,points[0],rtol=0,atol=1e-9) for p in points):continue
        for piece in outside_pieces(points,center,cut['radius']):
            if not runs or np.linalg.norm(runs[-1][-1][-1]-piece[0])>1e-8:runs.append([])
            runs[-1].append(piece)
    if len(runs)>1 and np.linalg.norm(runs[-1][-1][-1]-runs[0][0][0])<1e-8:
        runs[0]=runs.pop()+runs[0]
    pen=SVGPathPen(None,ntos=lambda x:format(x,'.12g'))
    for run in runs:
        pen.moveTo(tuple(run[0][0]))
        for piece in run:
            if len(piece)==2:pen.lineTo(tuple(piece[-1]))
            else:pen.curveTo(*(tuple(p) for p in piece[1:]))
        pen.endPath()
    return pen.getCommands()
