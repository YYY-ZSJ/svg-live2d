"""仅在回环随机端口模拟 Cubism Editor 公共 JSON 接口，核对授权边界和文件内容。"""
import json
import tempfile
import threading
import unittest
from pathlib import Path

from websockets.sync.server import serve
from observe import HERE,browser_for,open_page,pack,sync_playwright

TOKEN='fixture-token-do-not-store'


def handler(ws,requests,mode):
    methods=[]
    requests.append(methods)
    for packet in ws:
        assert TOKEN not in packet
        request=json.loads(packet)
        action=request['Method']
        methods.append(action)
        assert request['Type']=='Request' and request['RequestId']==str(len(methods))
        response={**request,'Type':'Response'}
        if action=='RegisterPlugin':
            data=dict(Token=TOKEN)
        elif action=='GetIsApproval':
            data=dict(Result=methods.count(action)>1 and mode!='cancel')
        elif action=='GetCurrentModelUID':
            uid='second' if mode=='changed' and methods.count(action)>1 else 'first'
            data=dict(ModelUID=uid)
        else:
            assert request['Data']=={'ModelUID':'first'}
            if action=='GetParameters':
                if mode=='closed':
                    ws.close()
                    return
                if mode=='error':
                    ws.send(json.dumps({**response,'Type':'Error','ErrorType':'InvalidModel'}))
                    continue
                data=dict(Parameters=[dict(Id='Wind',Name='风力',GroupUID='5920',Min=-10,Max=10,Default=0,Repeat=True,
                                           Type=0,Keyform=[dict(Value=v) for v in [-10,0,10]])])
            elif action=='GetParameterValues':
                data=dict(Parameters=[dict(Id='Wind',Value=7)])
            elif action=='GetParameterGroups':
                data=dict(Groups=[dict(GroupUID='5920',GroupName='服饰')])
            else:
                raise AssertionError(action)
        ws.send(json.dumps({'Type':'Event','Method':'Updated','Data':{}}))
        ws.send(json.dumps({**response,'RequestId':'9999','Data':{}}))
        ws.send(json.dumps({**response,'Data':data}))


class ExternalEditor(unittest.TestCase):
    def test_readonly(self):
        calls,mode=[],['normal']
        with serve(lambda ws:handler(ws,calls,mode[0]),'127.0.0.1',0) as server:
            port=server.socket.getsockname()[1]
            thread=threading.Thread(target=server.serve_forever,daemon=True)
            thread.start()
            try:
                self.exercise(port,calls,mode)
            finally:
                server.shutdown()
                thread.join(timeout=2)

    def exercise(self,port,calls,mode):
        with tempfile.TemporaryDirectory() as tmp,sync_playwright() as api,browser_for(api) as browser:
            html=Path(tmp)/'editor.html'
            pack(HERE/'examples/export-evidence/sleeve.svgrig.json',html,'editor')
            p=open_page(browser,html,(1390,890),False)
            p.set_default_timeout(8000)
            p.get_by_text('外部格式交换',exact=True).click()
            p.get_by_label('交换格式').select_option('cubism-bindings')
            p.get_by_label('本机 Editor 端口').fill(str(port))
            button=p.get_by_role('button',name='连接并读取参数')
            button.click()
            p.wait_for_function("document.body.innerText.includes('已断开连接 · 1 个参数')")
            self.assertNotIn('Wind',p.evaluate("studio.snapshot().pose"))
            with p.expect_download() as result:
                p.get_by_role('button',name='保存原始参数快照').click()
            raw=result.value.path().read_text(encoding='utf8')
            self.assertNotIn(TOKEN,raw)
            self.assertEqual(json.loads(raw)['parameters']['Wind']['keys'],[-10,0,10])
            p.get_by_role('button',name='导入到工程').click()
            p.wait_for_function("studio.snapshot().rig.parameterBookmarks?.at(-1).values.Wind===7")
            self.assertNotIn(TOKEN,p.evaluate('JSON.stringify(studio.snapshot())'))
            self.assertEqual(p.evaluate('studio.snapshot().pose.Wind'),0)
            self.assertEqual(calls[0],['RegisterPlugin','GetIsApproval','GetIsApproval','GetCurrentModelUID',
                                        'GetParameters','GetParameterGroups','GetParameterValues','GetCurrentModelUID'])
            p.locator('#undo').click()
            p.wait_for_function("!studio.snapshot().rig.parameters.Wind")
            for scenario,error in [('changed','已切换模型'),('error','InvalidModel'),('closed','连接已关闭'),('cancel','已取消读取')]:
                mode[0]=scenario
                button.click()
                if scenario=='cancel':
                    p.wait_for_function("document.body.innerText.includes('请在 Cubism Editor 的外部应用设置')")
                    p.get_by_role('button',name='取消连接').click()
                p.wait_for_function("msg=>document.body.innerText.includes(msg)",arg=error)
                self.assertNotIn('Wind',p.evaluate("studio.snapshot().pose"))
            self.assertEqual(calls[-1],['RegisterPlugin','GetIsApproval'])


if __name__=='__main__':
    unittest.main()
