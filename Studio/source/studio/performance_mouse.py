"""Recreate the editable speech character from the existing mouse source and local recording."""
import argparse
import json
import shutil
import subprocess
from pathlib import Path
from observe import HERE


def apply(project, commands):
    subprocess.run(['node', str(HERE/'cli.mjs'), 'apply', str(project), '-'],
        input=json.dumps({'op': 'batch', 'commands': commands}), text=True, check=True, stdout=subprocess.DEVNULL)


def source(project):
    if project.exists():
        raise FileExistsError(project)
    shutil.copyfile(HERE/'examples/mouse-head.svgrig.json', project)
    commands = []
    for id_, label, minimum, default in [('mouthOpen', '张口', 0, 1), ('mouthWide', '唇宽', -1, 0), ('brow', '眉形', -1, 0)]:
        commands.append({'op': 'param.set', 'id': id_, 'value': {'label': label, 'min': minimum, 'max': 1, 'default': default}})

    def form(id_, target, parameter, pivot, shapes):
        commands.append({'op': 'form.set', 'value': {'id': id_, 'target': target, 'pivot': pivot,
            'axes': [{'parameter': parameter, 'keys': list(shapes)}],
            'keys': [{'at': [k], 'value': value} for k, value in shapes.items()]}})

    # Names and pivots are author-confirmed data for this asset. Its SVG already contains a full open mouth and a closed line.
    for target in ['oral_cavity', 'tongue', 'upper_teeth', 'upper_lip', 'lower_lip']:
        form('open-'+target, target, 'mouthOpen', [299, 501], {
            0: {'scale': [.92, .035], 'opacity': 0}, .12: {'scale': [.96, .15], 'opacity': 1}, 1: {}})
    commands.append({'op': 'slot.set', 'value': {'id': 'mouth-contact', 'choices': {'shut': 'mouth_closed', 'open': 'oral_cavity'},
        'active': 'open', 'parameter': 'mouthOpen', 'stops': [{'at': 0, 'choice': 'shut'}, {'at': .08, 'choice': 'open'}]}})
    form('lip-width', 'mouth', 'mouthWide', [298, 505], {
        -1: {'scale': [.78, 1.08]}, 0: {}, 1: {'scale': [1.24, .9], 'angle': -1.5}})
    for id_, pivot, sign in [('native-path-1157', [266, 344], 1), ('native-path-1158', [384, 360], -1)]:
        form('brow-'+id_, id_, 'brow', pivot, {-1: {'angle': -7*sign, 'move': [0, 4]}, 0: {}, 1: {'angle': 8*sign, 'move': [0, -4]}})
    commands += [
        {'op': 'physics-set', 'id': 'hair-follow', 'target': 'hair_back_L1', 'anchor': 'strand', 'kind': 'bend',
         'driver': 'yaw', 'gain': .6, 'frequency': 2.5, 'damping': .5, 'limit': 18, 'initial': 'cycle'},
        {'op': 'track', 'name': 'mouthOpen', 'keys': [[0, 0], [5, 0]]},
        {'op': 'track', 'name': 'yaw', 'keys': [[0, 0], [1, 16], [2, -16], [3, 10], [5, 0]]},
        {'op': 'track', 'name': 'pitch', 'keys': [[0, 0], [1, 10], [2, -10], [5, 0]]},
        {'op': 'track', 'name': 'blink', 'keys': [[0, 0], [.86, 0], [1, 1], [1.15, 0], [5, 0]]}]
    apply(project, commands)


def main():
    p=argparse.ArgumentParser(description=__doc__);p.add_argument('project',type=Path)
    p.add_argument('--wav',type=Path,default=HERE/'examples/performance-evidence/line.wav');args=p.parse_args()
    project=args.project.resolve();source(project)
    apply(project,[{'op':'expression-set','id':'smile','values':{'mouthWide':.8,'brow':.7}},
        {'op':'motion-layer','id':'smile-mix','clip':'smile','start':.1,'end':3.5,'weight':.7,'fadeIn':.25,'fadeOut':.25}])
    subprocess.run(['node',str(HERE/'performance-cli.mjs'),str(project),str(args.wav),'mouthOpen','dialogue','.25',
        json.dumps({'reference':.12,'floor':.012,'attack':.012,'release':.045})],check=True)


if __name__=='__main__':
    main()
