"""Kill real CLI writers at publication boundaries and check the bytes which can be recovered."""
import json
import os
from pathlib import Path
import subprocess
import tempfile
import time
import unittest
import zipfile

from test_workspace_recovery import cli
from observe import HERE
from release import build
from test_release import validate_zip


# Only the test child loads this hook. Its filesystem work up to the selected boundary is real.
HOOK = """
const fs=require('node:fs'),path=require('node:path');
const {functionName,stage,target,ready}=JSON.parse(process.env.STUDIO_TEST_WRITE_BARRIER);
const original=fs[functionName].bind(fs);
function pause(){fs.writeFileSync(ready,'ready');Atomics.wait(new Int32Array(new SharedArrayBuffer(4)),0,0,15000);}
fs[functionName]=(from,to,...args)=>{
  const match=path.resolve(to)===path.resolve(target);
  if(match&&stage==='before')pause();
  const result=original(from,to,...args);
  if(match&&stage==='after')pause();
  return result;
};
"""


def kill_at(work, arguments, function_name, stage, target, command=None):
    hook=work/'barrier.cjs'
    hook.write_text(HOOK,encoding='utf8')
    ready=work/'ready'
    data={'functionName':function_name,'stage':stage,'target':str(target),'ready':str(ready)}
    env={**os.environ,'STUDIO_TEST_WRITE_BARRIER':json.dumps(data)}
    with subprocess.Popen(['node','--require',str(hook),str(HERE/'cli.mjs'),*map(str,arguments)],
                          stdin=subprocess.PIPE,stdout=subprocess.DEVNULL,stderr=subprocess.PIPE,env=env) as child:
        try:
            if command:child.stdin.write(json.dumps(command).encode())
            child.stdin.close()
            limit=time.monotonic()+12
            while not ready.exists():
                if child.poll() is not None:raise AssertionError(child.stderr.read().decode())
                if time.monotonic()>limit:raise AssertionError('write barrier timed out')
                time.sleep(.02)
        finally:
            if child.poll() is None:child.kill()
            child.wait(timeout=10)


class DiskRecovery(unittest.TestCase):
    def test_dead_writer_before_first_backup_before_and_after_main_publish(self):
        for stage in ['first-backup','before-main','after-main']:
            with self.subTest(stage=stage),tempfile.TemporaryDirectory() as tmp:
                work=Path(tmp);file=work/'project.json';backup=work/'project.json.bak'
                cli('new',file,'original')
                if stage!='first-backup':cli('apply',file,'-',command={'op':'project.set','title':'saved'})
                old=file.read_bytes()
                kill_at(work,['apply',file,'-'],'renameSync','after' if stage=='after-main' else 'before',
                        backup if stage=='first-backup' else file,{'op':'project.set','title':'new edit'})
                self.assertTrue((work/'project.json.lock').is_file())
                expected=file.read_bytes()
                if stage=='first-backup':self.assertFalse(backup.exists())
                else:self.assertEqual(backup.read_bytes(),old)
                if stage=='after-main':self.assertEqual(json.loads(expected)['title'],'new edit')
                else:self.assertEqual(expected,old)
                self.assertIn('--latest-valid',cli('apply',file,'-',command={'op':'project.set','title':'blocked'},ok=False))
                restored=work/'recovered.json'
                self.assertEqual(cli('recover',file,restored,'--latest-valid')['source'],'current')
                self.assertEqual(restored.read_bytes(),expected)
                cli('apply',restored,'-',command={'op':'project.set','title':'continued'})
                cli('undo',restored)
                self.assertEqual(cli('info',restored)['title'],json.loads(expected)['title'])
                self.assertEqual(file.read_bytes(),expected)

    def test_invalid_candidates_transactions_and_destination_collisions(self):
        with tempfile.TemporaryDirectory() as tmp:
            work=Path(tmp);file=work/'project.json';backup=work/'project.json.bak';restored=work/'fresh.json'
            cli('new',file);base=file.read_bytes()
            cli('apply',file,'-',command={'op':'project.set','title':'saved'});saved=file.read_bytes()
            invalid=[{'op':'project.set','title':'stale','expectRevision':0},
                     {'op':'batch','commands':[{'op':'project.set','title':'half'},{'op':'attr','id':'missing','name':'d','value':'M2 2'}]},
                     {'op':'resource-set','uri':'ref.png','mime':'image/png','data':'eA==','sha256':'0'*64}]
            for cmd in invalid:
                cli('apply',file,'-',command=cmd,ok=False)
                self.assertEqual(file.read_bytes(),saved);self.assertEqual(backup.read_bytes(),base)
                self.assertFalse((work/'project.json.lock').exists())
            for kind in ['syntax','binding','resource']:
                model=json.loads(saved)
                if kind=='binding':model['rig']['skins']=[{'id':'loose','target':'missing','mesh':{'vertices':[[0,0],[1,0],[0,1]],'triangles':[[0,1,2]]}}]
                if kind=='resource':model['resources']={'ref.png':{'mime':'image/png','data':'eA==','sha256':'0'*64}}
                bad=b'{' if kind=='syntax' else json.dumps(model).encode()
                file.write_bytes(bad)
                other=work/(kind+'.json')
                result=cli('recover',file,other,'--latest-valid')
                self.assertEqual((result['source'],result['rejected'][0]['source']),('backup','current'),kind)
                self.assertEqual(other.read_bytes(),base);self.assertEqual(file.read_bytes(),bad)
            backup.write_bytes(b'{bad backup')
            self.assertIn('backup',cli('recover',file,restored,'--latest-valid',ok=False))
            self.assertFalse(restored.exists())
            file.write_bytes(saved);backup.write_bytes(base)
            jobs=[subprocess.Popen(['node',str(HERE/'cli.mjs'),'recover',str(file),str(restored),*options],
                                   stdout=subprocess.PIPE,stderr=subprocess.PIPE) for options in [[],['--latest-valid']]]
            results=[]
            for i,job in enumerate(jobs):
                out,err=job.communicate(timeout=10);results.append((i,job.returncode,out,err))
            winner,=[row for row in results if row[1]==0]
            self.assertIn('EEXIST',next(row[3] for row in results if row[1]!=0).decode())
            self.assertEqual(restored.read_bytes(),[base,saved][winner[0]])
            self.assertEqual(file.read_bytes(),saved);self.assertEqual(backup.read_bytes(),base)

    def test_interrupted_recovery_does_not_publish_partial_copy(self):
        with tempfile.TemporaryDirectory() as tmp:
            work=Path(tmp);file=work/'project.json';out=work/'recovered.json'
            cli('new',file);data=file.read_bytes()
            kill_at(work,['recover',file,out,'--latest-valid'],'linkSync','before',out)
            self.assertFalse(out.exists());self.assertEqual(file.read_bytes(),data)
            cli('recover',file,out,'--latest-valid')
            self.assertEqual(out.read_bytes(),data)

    def test_failed_release_preserves_working_zip_and_corrupt_archive_is_identified(self):
        with tempfile.TemporaryDirectory() as tmp:
            work=Path(tmp);file=work/'art.json';profile=work/'profile.json';package=work/'studio.zip';damaged=work/'damaged.zip'
            cli('new',file)
            profile.write_text(json.dumps({'title':'recover','projects':[{'id':'test','project':file.name,
                               'source':'generated empty document','license':'test fixture'}]}),encoding='utf8')
            build(profile,package);original=package.read_bytes();validate_zip(package,None)
            model=json.loads(file.read_bytes())
            model['resources']={'paint.png':{'mime':'image/png','sha256':'0'*64,'data':'eA=='}}
            file.write_text(json.dumps(model),encoding='utf8')
            with self.assertRaisesRegex(ValueError,'资源摘要'):build(profile,package)
            self.assertEqual(package.read_bytes(),original)
            with zipfile.ZipFile(package) as src,zipfile.ZipFile(damaged,'w',zipfile.ZIP_DEFLATED) as dest:
                for name in src.namelist():
                    dest.writestr(name,b'{}' if name=='projects/test/project.svgrig.json' else src.read(name))
            with self.assertRaisesRegex(ValueError,'projects/test/project.svgrig.json'):validate_zip(damaged,None)


if __name__=='__main__':unittest.main()
