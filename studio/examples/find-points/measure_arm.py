"""单独量机器人软臂与头壳。传入 clear.json 输出的编辑器，先测现稿再撤销一次测原稿。"""
import json
from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
from observe import browser_for, open_page, sync_playwright

# 主轴含首尾，加最初看图使用的三个帧间时刻。取样间距为静止图的用户单位。
TIMES = sorted({i / 30 for i in range(97)} | {.94, 1.52, 1.855})
STEP = .025

MEASURE = """([times,step])=>{
  studio.seek(0);
  const svg=document.querySelector('#drawing svg');
  const arm=svg.getElementById('path6506-0-1-2-0'),shell=svg.getElementById('rect6486-6-2-2-3');
  const radius=el=>parseFloat(getComputedStyle(el).strokeWidth)/2;
  const offset=radius(arm)+radius(shell);
  function samples(el){
    const n=el.getTotalLength(),list=[];
    for(let i=0;i<=Math.ceil(n/step);i++){
      const {x,y}=el.getPointAtLength(Math.min(n,i*step));
      list.push([x,y]);
    }
    return list;
  }
  // 头壳和臂各自只做刚性运动。壳的局部坐标中可以重复使用同一棵二维搜索树。
  function branch(pts,axis=0){
    if(!pts.length)return null;
    pts.sort((a,b)=>a[axis]-b[axis]);
    const mid=pts.length>>1;
    return [pts[mid],axis,branch(pts.slice(0,mid),1-axis),branch(pts.slice(mid+1),1-axis)];
  }
  function closestSquared(node,x,y,best){
    if(!node)return best;
    const [p,axis,left,right]=node;
    const dx=x-p[0],dy=y-p[1],d=axis?dy:dx;
    best=closestSquared(d<0?left:right,x,y,Math.min(best,dx*dx+dy*dy));
    return d*d<best?closestSquared(d<0?right:left,x,y,best):best;
  }
  const tree=branch(samples(shell)),line=samples(arm);
  return times.map(t=>{
    studio.seek(t);
    const {a,b,c,d,e,f}=shell.getScreenCTM().inverse().multiply(arm.getScreenCTM());
    if(Math.max(Math.abs(a*a+b*b-1),Math.abs(c*c+d*d-1),Math.abs(a*c+b*d))>1e-5)
      throw Error('这份量测只适用于两层之间的刚性变换');
    let best=Infinity,tip;
    for(const [x,y] of line){
      best=closestSquared(tree,a*x+c*y+e,b*x+d*y+f,best);
      if(tip===undefined)tip=best;
    }
    return [t,Math.sqrt(best)-offset,Math.sqrt(tip)-offset];
  });
}"""


def measure(page):
    rows = page.evaluate(MEASURE, [TIMES, STEP])
    return dict(samples=len(rows), armOverlap=sum(gap < 0 for _, gap, _ in rows),
                shoulderOverlap=sum(tip < 0 for _, _, tip in rows),
                extraOverlap=sum(gap < 0 <= tip for _, gap, tip in rows),
                gapAt41=round(next(gap for t, gap, _ in rows if t == 41 / 30), 5))


def check(browser, editor):
    page = open_page(browser, editor, (1280, 940), False, offline=True)
    try:
        current = measure(page)
        page.evaluate("studio.dispatch({op:'undo'})")
        original = measure(page)
        print(json.dumps(dict(before=original, after=current)))
        if current['extraOverlap'] or original['extraOverlap'] == 0:
            raise ValueError('检查头壳边缘是否仍与臂身相交，并确认编辑器保留了这一步的撤销')
    finally:
        page.close()


if __name__ == '__main__':
    with sync_playwright() as api, browser_for(api) as browser:
        check(browser, Path(sys.argv[1]))
