"""One explicitly supplied, self-contained visual stage for one proof source."""
import base64
import io
from PIL import Image

FRAME_TIMEOUT_MS = 45000
CHECK_CANVAS = """async frame=>{
    if(typeof window.studioProof!=='function')throw Error('校样页需要定义 window.studioProof');
    const canvas=await window.studioProof(frame);
    if(!(canvas instanceof HTMLCanvasElement)||canvas.width!==frame.width||canvas.height!==frame.height)
        throw Error('校样页需要返回指定尺寸的 canvas');
    return canvas;
}"""


def visual_reader(browser, player, source, region, size):
    # Keep stage code in a separate, offline context. The rig is evaluated by
    # Studio, not by the host. A model or a request cannot select a stage.
    page = browser.new_page(viewport={'width':size[0], 'height':size[1]}, offline=True,
                            accept_downloads=False, service_workers='block')
    page.context.route('**/*', lambda route: route.abort())
    page.set_content(source)
    details = player.evaluate("""()=>{
        const {view,pose,source}=studio.snapshot();
        const attrs=Object.entries(source.svg[1]).filter(([k])=>k.startsWith('data-'));
        return {view,rest:pose,attributes:Object.fromEntries(attrs)};
    }""")
    details.update(width=size[0], height=size[1], region=region)

    def render(time):
        pose = player.evaluate("t=>(t===null?studio.preview({}):studio.seek(t)).pose", time)
        png = page.evaluate("""async ([frame, timeout])=>{
            const render=CHECK_CANVAS;
            let timer;
            try{
                const expired=new Promise((_,fail)=>{
                    timer=setTimeout(()=>fail(Error('画面页未完成第 '+frame.time+' 秒的校样')),timeout);
                });
                const canvas=await Promise.race([render(frame),expired]);
                return canvas.toDataURL('image/png').split(',')[1];
            }finally{clearTimeout(timer);}
        }""".replace("CHECK_CANVAS",CHECK_CANVAS), [dict(**details, time=time, pose=pose), FRAME_TIMEOUT_MS])
        pic = Image.open(io.BytesIO(base64.b64decode(png, validate=True)))
        if pic.size != size:
            raise ValueError('校样画面尺寸不匹配')
        return pic.convert('RGBA')

    return render
