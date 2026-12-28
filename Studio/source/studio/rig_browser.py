"""离线绑定课例的浏览器往返测试入口。"""
import json
import os
import subprocess
from pathlib import Path

from observe import HERE, pack


def fixture(root, name, **options):
    src = root / (name + ".svgrig.json")
    script = """const [name,options]=process.argv.slice(1);
        const lesson=await import('./example-'+name+'.mjs');
        console.log(JSON.stringify(lesson[name](options==='{}'?undefined:JSON.parse(options))))"""
    src.write_bytes(subprocess.check_output(
        ["node", "--input-type=module", "-e", script, name, json.dumps(options)], cwd=HERE))
    pack(src, root / "editor.html", "editor")


def canvas_point(page, point):
    return page.locator("#drawing > svg").evaluate("""(svg,p)=>{
        const q=new DOMPoint(...p).matrixTransform(svg.getScreenCTM());return [q.x,q.y];
    }""", point)


def snapshot(page, name):
    if os.getenv("RIG_SHOTS"):
        folder = Path(os.environ["RIG_SHOTS"])
        folder.mkdir(exist_ok=True, parents=True)
        page.screenshot(path=folder / (name + ".png"))


def saved_release(page, folder, *, clean=True):
    with page.expect_download() as task:
        page.locator("#save").click()
    saved = folder / "saved.svgrig.json"
    task.value.save_as(saved)
    path = folder / "play.html"
    pack(saved, path, "release")
    page.goto(path.as_uri() + "?autoplay=0&clean=" + str(int(clean)))
    page.wait_for_function("!!window.svgLive2D")
    return saved
