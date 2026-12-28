"""Native per-face references drawn on the unchanged full output pixel grid."""
import numpy as np
from test_hair_fork_authored import capture


class FullReference:
    def __init__(self,browser,source,size,group):
        self.page=browser.new_page(viewport=dict(zip(('width','height'),size)))
        self.page.goto(source.as_uri())
        self.page.evaluate("""([size,id])=>{
          const root=document.documentElement,paint=document.getElementById(id);
          root.setAttribute('width',size[0]);root.setAttribute('height',size[1]);
          const group=document.createElementNS(root.namespaceURI,'g');
          paint.before(group);group.append(paint);
          const m=DOMMatrix.fromMatrix(root.getScreenCTM().inverse().multiply(group.getScreenCTM()));
          window.fullReference=values=>{const a=new DOMMatrix(values);
            const r=m.inverse().multiply(a).multiply(m);
            group.setAttribute('transform','matrix('+[r.a,r.b,r.c,r.d,r.e,r.f].join(' ')+')');
          };
        }""",[size,group])

    def tiles(self,items,locations,side):
        groups={}
        for index,(_,matrix) in enumerate(items):groups.setdefault(tuple(matrix),[]).append(index)
        tiles=[None]*len(items)
        for matrix,indices in groups.items():
            self.page.evaluate('v=>fullReference(v)',matrix)
            image=np.asarray(capture(self.page))
            for index in indices:
                x,y=locations[index][1]
                # The density audit only uses alpha; retain its existing premultiplied float scale.
                tiles[index]=image[y:y+side,x:x+side].astype(np.float32)
        return tiles

    def close(self):self.page.close()
