"""Aggregate a sparse border-length-weighted material vote between visible native paint IDs."""
import numpy as np


def neighbor_votes(codes,table,keys,probabilities):
    # Dense indices are local to this image. Unresolved pixels have index zero.
    key_indices={key:i+1 for i,key in enumerate(keys)}
    values,inverse=np.unique(codes,return_inverse=True)
    lookup=np.array([key_indices.get(table.get(int(value)),0) for value in values])
    grid=lookup[inverse].reshape(codes.shape)
    count=len(keys)+1;pairs=[]
    for left,right in ((grid[:-1],grid[1:]),(grid[:,:-1],grid[:,1:])):
        boundary=(left!=right)&(left>0)&(right>0)
        a,b=left[boundary],right[boundary]
        pairs.extend((a*count+b,b*count+a))
    encoded,lengths=np.unique(np.concatenate(pairs),return_counts=True)
    source=encoded//count;neighbor=encoded%count
    votes=np.zeros((count,probabilities.shape[1]))
    np.add.at(votes,source,probabilities[neighbor-1]*lengths[:,None])
    perimeter=np.bincount(source,weights=lengths,minlength=count)
    return (votes/np.maximum(1,perimeter[:,None]))[1:]
