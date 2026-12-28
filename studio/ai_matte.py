"""Preview the same offline browser pixels on other backgrounds without changing the artwork."""
from PIL import Image, ImageChops, ImageDraw


def isolate_artwork(page):
    # Remove only Studio's paper and controls. White paint in the SVG must survive.
    page.evaluate("""()=>{
        let art=document.getElementById('drawing');
        for(let parent=art.parentElement;parent;parent=parent.parentElement){
            parent.style.setProperty('background','transparent','important');
            for(const sibling of parent.children)if(sibling!==art&&sibling.style)
                sibling.style.setProperty('opacity','0','important');
            art=parent;
        }
    }""")


def papers(mode, size):
    if mode in ('both','white','dark'):
        colors={'white':'white','dark':'#172334'}
        return [(key.upper(),Image.new('RGB',size,color)) for key,color in colors.items()
                if mode=='both' or mode==key]
    if mode=='alpha':
        return [('ALPHA', None)]
    if mode=='checker':
        paper=Image.new('RGB',size,'#9baabb')
        draw=ImageDraw.Draw(paper)
        tile=14
        for y in range(0,size[1],tile):
            for x in range((y//tile%2)*tile,size[0],2*tile):
                draw.rectangle((x,y,x+tile-1,y+tile-1),fill='#e4ebf3')
        return [('GRID',paper)]
    raise ValueError('未知校样底色')


def on_paper(image,paper):
    alpha=image.getchannel('A')
    if paper is None:
        return alpha.convert('RGB')
    return Image.composite(image.convert('RGB'),paper,alpha)


def coverage(images):
    if images[-1] is None:
        return None
    alpha=images[-1].getchannel('A')
    hist=alpha.histogram()
    result={'clear':hist[0],'partial':sum(hist[1:255])}
    if len(images)==2:
        prior=images[0].getchannel('A')
        result['lost']=sum(ImageChops.subtract(prior,alpha).histogram()[4:])
        result['gained']=sum(ImageChops.subtract(alpha,prior).histogram()[4:])
    return result
