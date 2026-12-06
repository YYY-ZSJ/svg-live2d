"""回放已绑恒定骨权重的复合路径，打印拆分前后六个时刻的整幅像素差。"""
from pathlib import Path
import tempfile
from playwright.sync_api import sync_playwright
from import_svg import import_project
from observe import browser_for,open_page,pack
from test_export_media import difference,screenshot_surface,truth_page
from score_hair_continuations import write_json
from test_compound_paint import download
with tempfile.TemporaryDirectory() as td,sync_playwright() as api,browser_for(api) as browser:
    d=Path(td);svg=d/'path.svg'
    svg.write_text('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 96 64"><rect width="96" height="64" fill="white"/><g transform="translate(2 3)"><path id="coat" fill="#4a6593" d="M15 14h18v16H15z M54 21h12v10H54z"/></g></svg>',encoding='utf8')
    m=import_project(svg);p='swing'
    m['rig']['parameters']={p:{'min':-1,'max':1}};m['pose']={p:0}
    m['rig']['bones']=[{'id':'wrist','parent':None,'x':20,'y':22,'angle':0,'length':30,'drivers':{'x':[{'parameter':p,'gain':14}]}}]
    m['rig']['skins']=[{'id':'coat-skin','target':'coat','weights':{'wrist':1}}]
    m['animation']={'duration':2,'loop':True,'tracks':{p:[[0,0,'linear'],[.5,1,'linear'],[1,0,'linear'],[1.5,-1,'linear'],[2,0]]}}
    before=d/'before.json';write_json(before,m)
    h=d/'ed.html';pack(before,h,'editor');page=open_page(browser,h,(950,720),False)
    result=page.evaluate('q=>studio.sourceStroke(q)',{'contour':'coat','subpath':1,'splitId':'coat-island','pixelSize':96})
    split=result['separation']; print('建议',split,flush=True)
    page.evaluate('c=>studio.dispatch(c)',split['command']); after=d/'after.json';download(page,after);page.close()
    prior=d/'a.html';current=d/'b.html';pack(before,prior);pack(after,current)
    a=truth_page(browser,prior,(96,64));b=truth_page(browser,current,(96,64))
    print('整幅渲染差',[(t,difference(screenshot_surface(a,t),screenshot_surface(b,t))) for t in (0,.25,.5,1,1.5,2)],flush=True)
