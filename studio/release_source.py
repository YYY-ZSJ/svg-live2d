"""Stage the CLI and examples for both the portable release and the offline workshop."""
import argparse
import shutil
from pathlib import Path

from release_modeling import stage_skills

HERE=Path(__file__).resolve().parent
LESSONS={
    'ai-leaf.svg','ai-leaf-redraw.svg','ai-leaf-shift.svg',
    'ai-latch.svgrig.json','ai-arm.rig.json','ai-arm.svgrig.json','ai-arm.revised.svg','ai-arm.revise.json',
    'ai-ribbon.rig.json','ai-ribbon.svgrig.json','ai-ribbon.gust.json',
    'ai-ribbon.repeat.json','ai-ribbon.return.json',
    'ai-look.motion3.json','owl-chime.json','cat-answer.json','cat-greeting.json','cat-interact.json','crystal-interact.json','crystal.svgrig.json',
    'face-dialogue.csv','face-interact.json','face-marked-take.json','face-performance.json',
    'face-plan.json','face-plan.svg','face-recording.json','face-repair.json','face-take.json',
    'scene-plan.json','watch-interact.json','native-order-contacts.svg','observatory-stage.html','amber-eyes.json',
}
SLEEVE={
    'edge.json','proof.json','overlap.svg','cuff.svg','turn.json','fix.json','cuff-proof.json',
    'ribbon.json','ribbon-audit.json','ribbon-audit-short.json','ribbon-bend.json','ribbon-ease.json','ribbon-proof.json',
    'ribbon-cuts.json','ribbon-cuts-proof.json',
}
PORTRAIT=('prepare.mjs','acting.json','story.webp','detail.webp','proof.json','README.md')


def copy_portrait(source):
    folder=HERE.parent/'examples'/'portrait-acting'
    if not folder.is_dir():return
    dest=source/'examples'/'portrait-acting'
    dest.mkdir(parents=True)
    for name in PORTRAIT:
        path=folder/name
        if path.is_symlink() or path.resolve().parent!=folder:
            raise ValueError('外部引用 '+name)
        shutil.copyfile(path,dest/name)


def copy_source(root, modeling=False):
    target=root/'source'/'studio';target.mkdir(parents=True)
    (root/'成片转Spine.cmd').write_text(r'''@echo off
setlocal DisableDelayedExpansion
python -B -X utf8 "%~dp0source\studio\spine_media.py" %*
if errorlevel 1 (
    echo Requires Python 3.11+, Pillow, Node.js and FFmpeg with ffprobe. Use a new output name.
    pause
    exit /b 1
)
''',encoding='ascii',newline='\r\n')
    shutil.copyfile(HERE.parent/'LICENSE',target.parent/'LICENSE')
    stage_skills(target.parent, modeling)
    copy_portrait(target.parent)
    docs=HERE.parent/'docs'
    if docs.is_dir():shutil.copytree(docs,target.parent/'docs')
    for path in sorted(HERE.iterdir()):
        if not path.is_file():continue
        if path.suffix.lower() in {'.mjs','.py','.md'} or path.name in {
                'shell.html','release.html','sdk.html','stream.html','scene.html','face-worker.js',
                'studio.css','timeline-sheet.css','project-entry.css','stream.css','scene.css','interaction.css',
                'showcase.html','showcase.css','films.html','films.css','workshop.html','workshop.css','take-lab.html',
                'example-avatar.html','example-game.html',
                'motion-mouse.json','exposure-pink.json','requirements-release.txt','launcher.css','launcher.html'}:
            shutil.copyfile(path,target/path.name)
    for area in ('vision','examples','art-desk','roadmap-evidence'):
        for path in (HERE/area).rglob('*'):
            if not path.is_file() or '__pycache__' in path.parts:continue
            evidence=path.parent.name in {'exposure-evidence','motion-event-evidence','export-evidence'}
            if path.parent.name=='chain-evidence' and path.name=='chain.svgrig.json':evidence=True
            if path.parent.name=='material-evidence' and path.name=='material.svgrig.json':evidence=True
            if path.parent.name=='contact-evidence' and path.name in {'protocol.json','sewing-study.svg'}:evidence=True
            if path.parent==HERE/'examples' and path.name in LESSONS:evidence=True
            if path.parent.name in {'sewn-elbow','mesh-shapes','artist-owl','artist-run','portrait-turn'} and path.suffix in {'.json','.svg'}:evidence=True
            if path.parent.name=='artist-catch28':
                evidence=path.name in {'night.json','cut.json','mask.json','rig.json','gesture.json','repair.json'}
            if path.parent.name in {'artist-portrait','artist-robot','artist-dance','artist-wave','find-points','find-parts'}:
                evidence=path.name in {'answer.json','overlay.json','polish.json','proof.json','return.json','seam.json','clear.json','calls.json'}
            if path.parent.name=='portrait-echo' and path.name in {
                'acting.json','quiet.json','brows.json','brows-trial.json','brows-repair.json','blink.json','evidence.json',
            }:evidence=True
            if path.parent==HERE/'examples/continuation-evidence/manual-surface-span' and path.name=='xox.svg':evidence=True
            if path.parent.name in {'mesh-simplify','transfer-seams','brush-grid','take-spikes','scene-warm','scene-patch'} and path.name=='evidence.json':evidence=True
            if path.parent.name=='scene-instance' and path.name=='plan.json':evidence=True
            if path.parent.name=='scene-patch' and path.name=='revise.json':evidence=True
            if path.parent.name=='mesh-motion-check' and path.name in {'evidence.json','overlay.svg','compare-elbow.png'}:evidence=True
            if path.parent.name=='artist-star-catch' and path.name in {
                'arm.svg','paint-in.svg','build.json','play.json','brush.json','paint.json','retake.json'
            }:evidence=True
            if path.parent.name=='artist-parrot' and path.name in {'pose.json','detail.json','audit.json','evidence.json'}:evidence=True
            if path.parent.name=='find-unmatte' and path.name in SLEEVE:evidence=True
            if area=='art-desk' and path.suffix in {'.json','.css','.html'}:evidence=True
            if area=='roadmap-evidence' and path.suffix in {'.json','.md','.csv','.png'}:evidence=True
            if not evidence and path.suffix not in {'.py','.mjs','.md'} and path.name not in {'requirements.txt','ear-edit.json','anime-see-through.json','material-fusion-v1.json','material-fusion-adjacent-v2.json'}:continue
            if path.is_symlink() or not path.resolve().is_relative_to(HERE):raise ValueError('外部引用 '+path.name)
            dest=target/path.relative_to(HERE);dest.parent.mkdir(parents=True,exist_ok=True);shutil.copyfile(path,dest)


if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('folder',type=Path)
    copy_source(parser.parse_args().folder)
