"""Independently decode a GIF large enough to reset its full LZW dictionary repeatedly."""
import subprocess
import tempfile
import unittest
from pathlib import Path
from PIL import Image


class ExportCodec(unittest.TestCase):
    def test_gif_dictionary_and_transparent_disposal(self):
        studio=Path(__file__).resolve().parent
        program="""import fs from 'node:fs';import {animatedGif} from './export-gif.mjs';
        const [out,ref]=process.argv.slice(1),w=256,h=160,gif=animatedGif(w,h,false),rgba=new Uint8Array(w*h*4);
        let state=314159;for(let j=0;j<2;j++){for(let i=0;i<rgba.length;i+=4){
        state=(Math.imul(state,1664525)+1013904223)>>>0;let v=state>>>24;v=v===255?0:v;
        const transparent=(v<10)!==(j===1);rgba.set(transparent?[0,0,0,0]:[v,(v*7)%256,(v*41)%256,255],i);}
        fs.appendFileSync(ref,rgba);gif.add(rgba,7);}
        fs.writeFileSync(out,new Uint8Array(await gif.finish().arrayBuffer()));"""
        with tempfile.TemporaryDirectory() as d:
            target=Path(d)/'pixels.gif';raw=Path(d)/'pixels.rgba'
            subprocess.run(['node','--input-type=module','-e',program,str(target),str(raw)],cwd=studio,check=True)
            data=raw.read_bytes();step=256*160*4
            with Image.open(target) as image:
                self.assertEqual(image.n_frames,2);self.assertNotIn('loop',image.info)
                for i in range(2):
                    image.seek(i);self.assertEqual(image.convert('RGBA').tobytes(),data[i*step:(i+1)*step])
                    self.assertEqual(image.info['duration'],70)


if __name__=='__main__':unittest.main()
