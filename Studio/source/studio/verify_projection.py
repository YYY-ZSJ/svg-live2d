"""Observe the native face contour and source coverage in bone-local coordinates at both limits."""
import argparse
import json
import tempfile
from pathlib import Path
from playwright.sync_api import sync_playwright
from observe import browser_for, open_page, pack, screenshot
from verify_head import CHECK_TIMES, diff, picture


def verify(project, out):
    m=json.loads(project.read_text(encoding="utf-8"))
    with tempfile.TemporaryDirectory() as tmp, sync_playwright() as api, browser_for(api) as browser:
        html=Path(tmp)/"player.html";pack(project,html)
        pg=open_page(browser,html,list(map(int,m["view"][2:])))
        result=pg.evaluate("""m=>{
          const svg=document.querySelector('#drawing svg'), cfg=m.inspection.checks;
          const surface=id=>m.rig.surfaces.find(s=>s.id===id);
          const face=svg.getElementById(surface(cfg.outline).targets[0]), contour=face.querySelector('path');
          const nose=svg.getElementById(surface(cfg.nose).targets[0]), n=new DOMPoint(...surface(cfg.nose).center);
          const bound=contour.getBBox(), samples=[], length=contour.getTotalLength();
          const outline=Array.from({length:512},(_,i)=>contour.getPointAtLength(length*i/512));
          const hairs=m.rig.bone.members.map(id=>svg.getElementById(id)).filter(g=>g.querySelector('[data-spine]'));
          studio.preview({});
          const hit=(p,mat)=>{const s=p.matrixTransform(mat);return document.elementFromPoint(s.x,s.y);};
          const restFace=contour.getScreenCTM();
          for(let y=Math.ceil(bound.y);y<=bound.y+bound.height;y+=4)for(let x=Math.ceil(bound.x);x<=bound.x+bound.width;x+=4){
            const p=new DOMPoint(x,y);if(!contour.isPointInFill(p))continue;
            const el=hit(p,restFace);
            if(hairs.some(h=>h.contains(el)))samples.push(p);
          }
          const views=[];
          for(const [yaw,pitch] of [[0,0],[-16,-10],[16,10]]){
            studio.preview({yaw,pitch});
            const mat=contour.getScreenCTM(), pts=outline.map(p=>p.matrixTransform(mat));
            const xs=pts.map(p=>p.x),ys=pts.map(p=>p.y);
            const rel=n.matrixTransform(nose.getScreenCTM()).matrixTransform(mat.inverse());
            views.push({yaw,pitch,contour_width:Math.max(...xs)-Math.min(...xs),contour_height:Math.max(...ys)-Math.min(...ys),
              nose_delta_in_face:[rel.x-n.x,rel.y-n.y],
              hair_to_visible_face_samples:samples.filter(p=>face.contains(hit(p,mat))).length});
          }
          return {sample_pitch:4, originally_under_hair:samples.length, contour_samples:512, views};
        }""",m)
        result["corner_poses"]=pg.evaluate("""()=>{
          const eyes=[...document.querySelectorAll('#drawing [data-draw-surface]')];
          let gap=Infinity,count=0,error=0;
          for(const yaw of [-16,16])for(const pitch of [-10,10])for(const roll of [-5,5])for(const blink of [0,.5,1]){
            const state=studio.preview({yaw,pitch,roll,blink});
            const [l,r]=eyes.map(e=>e.getBoundingClientRect()).sort((a,b)=>a.x-b.x);
            gap=Math.min(gap,r.left-l.right);error=Math.max(error,state.rootError);count++;
          }
          return {count,min_orbit_box_gap_px:gap,max_solver_root_error:error};
        }""")
        assert result["corner_poses"]["min_orbit_box_gap_px"]>0
        benchmark="""async()=>{studio.seek(0);studio.play();
          const times=await new Promise(done=>{const a=[];function step(t){a.push(t);if(t-a[0]>=5000)done(a);else requestAnimationFrame(step);}requestAnimationFrame(step);});
          studio.pause();const d=times.slice(1).map((t,i)=>t-times[i]).sort((a,b)=>a-b);
          return {samples:d.length,elapsed_ms:times.at(-1)-times[0],median_ms:d[Math.floor(d.length/2)],p95_ms:d[Math.floor(d.length*.95)]};}"""
        result["matte_benchmark"]={}
        frames={}
        for name,layout in [("per_path",[]),("per_orbit",m["rig"]["drawIslands"])]:
            pg.evaluate("""layout=>{const m=studio.snapshot();m.rig.drawIslands=layout;studio.load(m);}""",layout)
            pg.evaluate("studio.seek(1.2)")
            count=pg.locator('#drawing [mask^="url(#studio-runtime-"]').count()
            result["matte_benchmark"][name]={"active_mattes":count,**pg.evaluate(benchmark)}
            frames[name]=[]
            for t in CHECK_TIMES:
                pg.evaluate("t=>studio.seek(t)",t);frames[name].append(picture(screenshot(pg)))
        result["composite_differences"]={str(t):diff(a,b) for t,a,b in zip(CHECK_TIMES,frames["per_path"],frames["per_orbit"])}
        assert result["matte_benchmark"]["per_orbit"]["active_mattes"]==1
    a,b,c=result["views"]
    assert a["hair_to_visible_face_samples"]==0 and min(b["hair_to_visible_face_samples"],c["hair_to_visible_face_samples"])>0
    assert abs(b["contour_width"]-c["contour_width"])>2 and b["nose_delta_in_face"][0]*c["nose_delta_in_face"][0]<0
    out.write_text(json.dumps(result,indent=2),encoding="utf-8");print(json.dumps(result))


if __name__=="__main__":
    ap=argparse.ArgumentParser(description=__doc__)
    ap.add_argument("project",type=Path);ap.add_argument("output",type=Path)
    args=ap.parse_args();verify(args.project,args.output)
