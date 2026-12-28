import json
from contextlib import redirect_stdout, redirect_stderr
from io import StringIO
import subprocess
from pathlib import Path
import sys
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import patch

from verify_cli_cost import HERE, compact, Calls, meter, read, totals


class Meter(unittest.TestCase):
    def test_text_capture_keeps_utf8_bytes_and_separates_errors(self):
        with TemporaryDirectory() as tmp, redirect_stdout(StringIO()) as out, redirect_stderr(StringIO()) as err:
            reply=subprocess.CompletedProcess([],1,'动作'.encode(),'诊断'.encode())
            with patch('verify_cli_cost.subprocess.run',return_value=reply):
                self.assertEqual(meter(Path(tmp),['ai'],False),1)
            self.assertEqual((out.getvalue(),err.getvalue()),('动作','诊断'))
            self.assertEqual(totals(Path(tmp))['outputBytes'],len(reply.stdout+reply.stderr))

    def test_success_failure_and_no_content_in_meter_files(self):
        with TemporaryDirectory() as tmp:
            folder=Path(tmp)
            log=folder/'meter'
            target=HERE/'examples/crystal.svgrig.json'
            stdin=compact({'kind':'tracks','q':'yaw','at':1}).encode()
            def call(*args,raw=b''):
                return subprocess.run([sys.executable,'-B','-X','utf8',str(HERE/'verify_cli_cost.py'),str(log),*args],
                                      cwd=folder,input=raw,capture_output=True)
            good=call('ai',target,'find','-',raw=stdin)
            self.assertEqual(good.returncode,0,good.stderr[:300])
            self.assertEqual(json.loads(good.stdout)['items'][0]['id'],'yaw')
            bad=call('ai',target,'do','-',raw='{"私密字段":1}'.encode())
            self.assertEqual(bad.returncode,1)
            self.assertFalse(bad.stdout)
            self.assertIn('私密字段',json.loads(bad.stderr)['error'])
            summary=json.loads(call().stdout)
            self.assertEqual(summary['calls'],2)
            self.assertEqual(summary['failed'],1)
            self.assertEqual(summary['outputBytes'],len(good.stdout)+len(bad.stderr))
            self.assertEqual(summary,totals(log))
            for path in log.iterdir():
                self.assertEqual(set(read(path)),{'exitCode','inputBytes','outputBytes'})
            reference=Calls(folder,None)
            reference.call('ai',str(target),'find','-',stdin=stdin)
            reference.call('ai',str(target),'do','-',stdin='{"私密字段":1}'.encode(),fail=None)
            for field in ['calls','inputBytes','outputBytes']:
                self.assertEqual(summary[field],reference.result()[field])

    def test_summary_during_capture_does_not_publish_partial_data(self):
        with TemporaryDirectory() as tmp:
            folder=Path(tmp)
            def running(args,**kwargs):
                self.assertEqual(totals(folder),dict(calls=0,failed=0,pending=1,inputBytes=0,outputBytes=0))
                return subprocess.CompletedProcess(args,0,b'',b'')
            with patch('verify_cli_cost.subprocess.run',side_effect=running):
                self.assertEqual(meter(folder,['ai'],False),0)
            done=totals(folder)
            self.assertEqual(done['calls'],1)
            self.assertNotIn('pending',done)
            old=folder/'studio-call-reserved.json'
            old.touch()
            self.assertEqual(totals(folder),{**done,'pending':1})
            old.write_bytes(b'{')
            with self.assertRaises(json.JSONDecodeError):
                totals(folder)

    def test_file_cost_is_separate_from_argv_and_never_logged_as_text(self):
        with TemporaryDirectory() as tmp:
            folder=Path(tmp)
            log=folder/'meter'
            argv=[sys.executable,'-B','-X','utf8',HERE/'verify_cli_cost.py','--recipe',log,
                  'ai',HERE/'examples/crystal.svgrig.json','do']
            raw='{"私密字段":1}\r\n'.encode()
            (folder/'差异.json').write_bytes(raw)
            result=subprocess.run([*argv,'差异.json'],cwd=folder,capture_output=True)
            self.assertEqual(result.returncode,1)
            summary=totals(log)
            self.assertEqual(summary['recipeCalls'],1)
            self.assertEqual(summary['recipeBytes'],len(raw))
            self.assertNotIn('recipeTokens',summary)
            self.assertEqual(summary['failed'],1)
            self.assertNotIn('私密字段',next(log.glob('*.json')).read_text())
            duplicate=subprocess.run([*argv,'-'],cwd=folder,input=raw,capture_output=True)
            self.assertIn('已按原文计入',duplicate.stderr.decode())
            self.assertEqual(summary,totals(log))
