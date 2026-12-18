"""Create the main skill and the complete six-skill download from the same inputs as Studio."""
import argparse
import json
import tempfile
from pathlib import Path

from release import digest, write_archive
from release_modeling import stage_skills


def build(output):
    output.mkdir(parents=True, exist_ok=True)
    hashes = {}
    for name, complete in [('svg-live2d.zip', False), ('svg-live2d-modeling.zip', True)]:
        target = output / name
        if target.exists():
            raise FileExistsError(target)
        with tempfile.TemporaryDirectory(dir=output) as temp:
            source = Path(temp) / 'package'
            stage_skills(source, complete)
            write_archive(source, target)
            hashes[name] = digest(target)
    return hashes


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('output', type=Path)
    print(json.dumps(build(parser.parse_args().output), indent=2))
