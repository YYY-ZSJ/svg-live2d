"""Order-preserving assignment of endpoints on opposing lips of a narrow occluder."""
import numpy as np

SKIP = 1.1
AMBIGUITY = .20


def prefix_cost(cost):
    n,m = cost.shape
    result=np.empty((n+1,m+1))
    result[0]=np.arange(m+1)*SKIP
    result[:,0]=np.arange(n+1)*SKIP
    for i in range(n):
        for j in range(m):
            result[i+1,j+1]=min(result[i,j+1]+SKIP,result[i+1,j]+SKIP,result[i,j]+cost[i,j])
    return result


def ordered_pairs(left,right,cost):
    if not len(left) or not len(right):
        return []
    prefix=prefix_cost(cost)
    suffix=prefix_cost(cost[::-1,::-1])[::-1,::-1]
    pairs=[]
    for i,endpoint in enumerate(left):
        match=prefix[i,:-1]+cost[i]+suffix[i+1,1:]
        alternative_skip=np.min(prefix[i]+SKIP+suffix[i+1])
        j=int(match.argmin())
        best=match[j]
        if not np.isfinite(best):
            continue
        match[j]=np.inf
        # Best complete assignment that *excludes* this edge, including dropping this endpoint.
        if min(match.min(),alternative_skip)-best >= AMBIGUITY:
            pairs.append((endpoint,right[j]))
    return pairs


def assignments(options, ends):
    unseen=set(options)
    chosen=[]
    while unseen:
        pending=[min(unseen)]
        component=set()
        while pending:
            p=pending.pop()
            if p in component:
                continue
            component.add(p)
            pending.extend(q for _,q,_ in options[p] if q not in component)
        unseen.difference_update(component)
        keys=sorted(component)
        dirs=np.array([ends[k][1] for k in keys])
        values,axes=np.linalg.eigh(dirs.T@dirs)
        if values[0] > .38*values[1]:
            # No shared bundle orientation. Only mutually unambiguous pairs survive.
            best={}
            for k in keys:
                ranked=sorted((c,o) for c,o,_ in options[k])
                if len(ranked)==1 or ranked[1][0]-ranked[0][0]>=AMBIGUITY:
                    best[k]=ranked[0][1]
            chosen.extend((k,v) for k,v in best.items() if k<v and best.get(v)==k)
            continue
        axis=axes[:,-1]
        normal=np.array([-axis[1],axis[0]])
        def side(k):
            return ends[k][1]@axis>0
        left,right=([k for k in keys if side(k)==s] for s in (True,False))
        for group in (left,right):
            group.sort(key=lambda k: float(ends[k][0]@normal))
        columns={k:j for j,k in enumerate(right)}
        costs=np.full((len(left),len(right)),np.inf)
        for i,k in enumerate(left):
            for c,q,_ in options[k]:
                if q in columns:
                    costs[i,columns[q]]=c
        chosen.extend(ordered_pairs(left,right,costs))
    return chosen

