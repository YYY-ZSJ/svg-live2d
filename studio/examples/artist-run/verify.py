"""在仓库根目录运行。单窗、断网、软件光栅，直接读出播放页的姿态和图层位置。"""
import math
from pathlib import Path
import sys
sys.path.insert(0,str(Path('studio').resolve()))
from observe import browser_for,open_page,sync_playwright

# 按编舞记录两只鞋连续落地的区间，含两端的整帧。
stance = [('A',i,i+4) for i in (0,16,32,48,240,256,272,288)]
stance += [('B',i,i+4) for i in (8,24,40,248,264,280)]
stance += [('A',64,66),('A',79,229),('B',58,85),('B',94,236)]
def check(page):
    data=page.evaluate("""()=>{
      const root=document.getElementById('clawA').ownerSVGElement;
      const local=(m,x,y)=>new DOMPoint(x,y).matrixTransform(new DOMMatrix(m).inverse());
      // 这组矩阵只对应署名原画重排后的静止父组。握心及鞋底标记定义于原画画布。
      const a=[1.4034,0,0,1.4034,108.79-142.7,31.842-240.72];
      const b=[-1.4034,0,0,1.4034,108.79+884.58,31.842-240.72];
      const h1=local(a,333,361),h2=local(b,626.46,361);
      const f1=local(a,449,446.5),f2=local([-1.4034,0,0,1.4034,108.79+890.51,31.842-241.21],516,446);
      const values=[];
      for(let i=0;i<=300;i++){
        const m=studio.seek(i/30).modeling, inv=root.getScreenCTM().inverse();
        function point(id,p){
          const v=p.matrixTransform(inv.multiply(document.getElementById(id).getScreenCTM()));
          return [v.x,v.y];
        }
        values.push({ik:Math.max(...Object.values(m.constraintError)),A:point('shoeA',f1),B:point('shoeB',f2),
          hands:[point('clawA',h1),point('clawB',h2)],grips:[point('baton',new DOMPoint()),point('baton',new DOMPoint(0,60))],
          pose:Object.values(m.bones).flat()});
      }
      return values;
    }""")
    drift=[math.dist(r[side],data[start][side]) for side,start,end in stance for r in data[start:end+1]]
    grip=[math.dist(r['hands'][j],r['grips'][j]) for j,start,end in [(0,0,150),(1,141,300)] for r in data[start:end+1]]
    worst=max(r['ik'] for r in data)
    print('站脚',len(drift),max(drift),'握点',len(grip),max(grip),'IK',worst)
    assert max(drift)<.001 and max(grip)<.001 and worst<1e-6
    return [row['pose'] for row in data]

if __name__=='__main__':
    editor,player=map(Path,sys.argv[1:])
    with sync_playwright() as api,browser_for(api) as browser:
        p=open_page(browser,editor,(1280,770),capture=False,offline=True)
        first=check(p)
        p.goto(player.resolve().as_uri())
        p.wait_for_function('!!window.studio')
        p.evaluate('studio.pause()')
        second=check(p)
        error=max(math.dist(a,b) for a,b in zip(first,second,strict=True))
        print('编辑和播放页 301 刻骨矩阵差',error)
        assert error<1e-7
