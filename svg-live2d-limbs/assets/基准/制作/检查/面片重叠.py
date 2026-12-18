"""按拓扑排除共享顶点的邻面，检查其余面片在三维空间的相交。"""
from mathutils.bvhtree import BVHTree

def overlap(faces):
    used=[set(f) for f in faces]
    def intersections(points):
        tree=BVHTree.FromPolygons(points,faces)
        return ((a,b) for a,b in tree.overlap(tree) if a<b and used[a].isdisjoint(used[b]))
    return intersections
