"""Explicit local HTML host for timed bitmap exports only."""
from ai_stage import CHECK_CANVAS, FRAME_TIMEOUT_MS


# The sandbox has an opaque origin. The only reply travels through the private
# port created for this frame. No host script is inserted into the project.
RECEIVE = """()=>{
    const render=CHECK_CANVAS;
    addEventListener('message',async event=>{
        if(event.source!==parent||event.ports.length!==1)return;
        const port=event.ports[0];
        try{
            const canvas=await render(event.data);
            const image=await createImageBitmap(canvas);
            port.postMessage({image},[image]);
        }catch(e){port.postMessage({error:e?.message||String(e)});}
        finally{port.close();}
    });
}""".replace('CHECK_CANVAS', CHECK_CANVAS)


# Use Studio's solved pose. Hand the regular encoder a same-size canvas, so
# alpha-aware downsampling, selection clocks and audio are shared with SVG.
FACTORY = """([host,timeout])=>(native,model)=>{
    const {width,height,view:region}=native;
    const attributes=Object.fromEntries(Object.entries(model.source.svg[1]).filter(([k])=>k.startsWith('data-')));
    const options={width,height,view:model.view,region,rest:model.pose,attributes};
    const canvas=document.createElement('canvas');
    canvas.width=width;canvas.height=height;
    const ctx=canvas.getContext('2d');
    ctx.globalCompositeOperation='copy';
    let last;
    function request(frame){
        return new Promise((resolve,reject)=>{
            const {port1,port2}=new MessageChannel();
            const timer=setTimeout(()=>fail('等待超时，画面页未完成导出'),timeout);
            function close(){clearTimeout(timer);port1.close();}
            function fail(reason){
                close();
                const at=frame.time==null?'静态姿态':frame.time+' 秒';
                reject(Error('本机画面 '+at+' · '+reason));
            }
            port1.onmessageerror=()=>fail('无法读取本机画面');
            port1.onmessage=({data})=>{
                if(data.error)return fail(data.error);
                close();
                resolve(data.image);
            };
            try{host.contentWindow.postMessage(frame,'*',[port2]);}
            catch(e){close();reject(e);}
        });
    }
    async function pixels(time=null,manual){
        const {pose}=native.render(time,manual);
        const stepSeconds=last==null||time==null?0:Math.max(0,time-last);
        const image=await request({...options,pose,time,stepSeconds});
        try{
            if(image.width!==width||image.height!==height)throw Error('本机画面尺寸不匹配');
            ctx.drawImage(image,0,0);
            last=time;
            return canvas;
        }finally{image.close();}
    }
    return {width,height,view:region,pixels};
}"""


def attach_stage(page, html):
    page.context.route('**/*', lambda route:route.abort())
    handle = page.evaluate_handle("""([source,timeout])=>new Promise((resolve,reject)=>{
        const el=document.createElement('iframe');
        el.setAttribute('sandbox','allow-scripts');
        el.setAttribute('referrerpolicy','no-referrer');
        const timer=setTimeout(()=>reject(Error('载入本机画面页超时')),timeout);
        el.onload=()=>{clearTimeout(timer);resolve(el);};
        el.srcdoc=source;
        document.body.append(el);
    })""", [html,FRAME_TIMEOUT_MS])
    stage = handle.as_element().content_frame()
    stage.wait_for_load_state('load',timeout=FRAME_TIMEOUT_MS)
    stage.evaluate(RECEIVE)
    return page.evaluate_handle(FACTORY,[handle,FRAME_TIMEOUT_MS])
