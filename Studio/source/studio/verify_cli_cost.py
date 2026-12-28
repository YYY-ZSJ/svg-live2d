"""Count actual Studio requests and replies. Tokenization is optional and outside Studio."""
import argparse
import json
import os
from pathlib import Path
import subprocess
import sys
from tempfile import NamedTemporaryFile

HERE = Path(__file__).resolve().parent


def compact(value):
    return json.dumps(value,ensure_ascii=False,separators=(',',':'))


def read(path):
    return json.loads(path.read_bytes())


def metrics(label,stdin,reply,encoder):
    request=compact(label).encode()+b'\n'+stdin
    row={'inputBytes':len(request),'outputBytes':len(reply)}
    if encoder:
        row['inputTokens']=len(encoder.encode_ordinary(request.decode()))
        row['outputTokens']=len(encoder.encode_ordinary(reply.decode()))
    return row


class Calls:
    def __init__(self,folder,encoder):
        self.folder=folder
        self.encoder=encoder
        self.rows=[]

    def call(self,op,*args,stdin=b'',paths=0,fail=False):
        argv=[a if isinstance(a,str) else compact(a) for a in (op,*args)]
        node=['node',*argv] if op=='-p' else ['node',str(HERE/'cli.mjs'),*argv]
        label=['node',*argv] if op=='-p' else ['node','cli.mjs',*argv]
        result=subprocess.run(node,cwd=self.folder,input=stdin,capture_output=True,env={**os.environ,'PYTHONUTF8':'1'})
        if fail is None:
            fail=result.returncode!=0
        if fail:
            assert result.returncode!=0 and not result.stdout,result.stdout.decode('utf8')
        else:
            assert result.returncode==0 and not result.stderr,result.stderr.decode('utf8')
        reply=result.stderr if fail else result.stdout
        self.rows.append({'op':op,**metrics(label,stdin,reply,self.encoder),'rawSVGPaths':paths})
        return json.loads(reply)

    def result(self):
        sums={k:sum(row[k] for row in self.rows) for k in self.rows[0] if k!='op'}
        return {'calls':len(self.rows),'uiActions':0,**sums,'steps':self.rows}

def totals(folder):
    rows=[]
    pending=0
    for file in folder.glob('studio-call-*'):
        if file.suffix=='.pending':
            pending+=1
        elif file.suffix=='.json':
            data=file.read_bytes()
            if data:
                rows.append(json.loads(data))
            else:
                # Older meters reserved the final filename before starting Studio.
                pending+=1
    result={'calls':len(rows),'failed':sum(r['exitCode']!=0 for r in rows)}
    if pending:
        result['pending']=pending
    for key in ('inputBytes','outputBytes'):
        result[key]=sum(r[key] for r in rows)
    counted=[row for row in rows if 'inputTokens' in row]
    if counted:
        result['tokenizedCalls']=len(counted)
        for key in ('inputTokens','outputTokens'):
            result[key]=sum(row[key] for row in counted)
    recipes=[r for r in rows if 'recipeBytes' in r]
    if recipes:
        result['recipeCalls']=len(recipes)
        result['recipeBytes']=sum(r['recipeBytes'] for r in recipes)
        tokenized=[r for r in recipes if 'recipeTokens' in r]
        if tokenized:
            result['tokenizedRecipes']=len(tokenized)
            result['recipeTokens']=sum(r['recipeTokens'] for r in tokenized)
    return result


def recipe_size(argv,encoder):
    if len(argv)<4 or argv[0]!='ai' or argv[2]!='do' or argv[3]=='-' or argv[3].lstrip().startswith('{'):
        raise SystemExit('--recipe 只用于 ai 工程 do 配方文件，内联和标准输入已按原文计入')
    source=Path(argv[3]).read_bytes()
    counts={'recipeBytes':len(source)}
    if encoder:
        counts['recipeTokens']=len(encoder.encode_ordinary(source.decode()))
    return counts


def meter(folder,argv,tokens,recipe=False):
    if not argv:
        if not folder.is_dir():
            raise SystemExit('找不到计量目录')
        print(compact(totals(folder)))
        return 0
    encoder=None
    if tokens:
        import tiktoken
        encoder=tiktoken.get_encoding('o200k_base')
    extra=recipe_size(argv,encoder) if recipe else {}
    stdin=sys.stdin.buffer.read() if '-' in argv or '--stdin' in argv else b''
    folder.mkdir(parents=True,exist_ok=True)
    # Reserve a new record before running commands that may save a project.
    with NamedTemporaryFile(prefix='studio-call-',suffix='.pending',dir=folder,delete=False) as log:
        staged=Path(log.name)
        result=subprocess.run(['node',str(HERE/'cli.mjs'),*argv],input=stdin,capture_output=True,
                              env={**os.environ,'PYTHONUTF8':'1'})
        for stream,payload in ((sys.stdout,result.stdout),(sys.stderr,result.stderr)):
            if hasattr(stream,'buffer'):
                stream.buffer.write(payload)
            else:
                stream.write(payload.decode('utf8'))
        data=metrics(['node','cli.mjs',*argv],stdin,result.stdout+result.stderr,encoder)
        log.write(compact({'exitCode':result.returncode,**data,**extra}).encode())
    staged.rename(staged.with_suffix('.json'))
    return result.returncode


if __name__=='__main__':
    parser=argparse.ArgumentParser(description='记录每次短指令的输入、输出长度与退出码。省略命令时汇总。')
    parser.add_argument('--tokens',action='store_true',help='另用本机 tiktoken 的 o200k_base 分词')
    parser.add_argument('--recipe',action='store_true',help='ai 工程 do 配方文件时，另列配方文件原文字节与可选分词')
    parser.add_argument('folder',type=Path)
    parser.add_argument('command',nargs=argparse.REMAINDER)
    args=parser.parse_args()
    sys.exit(meter(args.folder,args.command,args.tokens,args.recipe))
