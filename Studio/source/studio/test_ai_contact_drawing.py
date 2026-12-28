"""A marker on a held object follows moving artwork. Retain editable keys."""
from pathlib import Path
import tempfile
import unittest

from verify_cli_cost import Calls, HERE, read


class DrawingContact(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.folder = Path(folder.name)
        self.call = Calls(self.folder,None).call
        arm = str(HERE/'examples/ai-arm.svgrig.json')
        setup = {'rig':[{'id':'handControl','root':[130,45],'targets':['hand']},
                        {'id':'ring','root':[95,85],'targets':['guide']}],
                 'keys':{'times':[0,.25,.75,1],'bones':{'ring':{'dx':[0,10,-10,0],'dy':[0,-5,-20,0]}}}}
        self.call('ai',arm,'do',setup,'--out','hand.json','--brief')
        self.original = (self.folder/'hand.json').read_bytes()
        self.pin = {'bone':'handControl','point':[0,0],'drawing':'guide','target':[95,85],
                    'from':.25,'to':.75,'fps':20,'fadeFrames':2,'maxError':.001}

    def test_measure_pin_reopen_release_and_undo(self):
        before = self.call('ai','hand.json','contact',self.pin)
        self.assertEqual(before['target'],[105,80])
        self.assertAlmostEqual(before['peak'],(45**2+20**2)**.5,places=4)
        result = self.call('ai','hand.json','do',{'contact':self.pin},'--out','held.json',
                           '--sheet','pin.png','--brief')
        row = result['contact']
        self.assertEqual(row['keys'],4)
        self.assertLess(row['after'],1e-6)
        self.assertIn(.25,result['times'])
        self.assertIn(.75,result['times'])
        self.assertEqual((self.folder/'hand.json').read_bytes(),self.original)
        old = read(self.folder/'hand.json')
        new = read(self.folder/'held.json')
        tracks = new['animation']['propertyTracks']
        self.assertEqual(tracks[:-3],old['animation']['propertyTracks'])
        self.assertEqual([t['channel'] for t in tracks[-3:]],['mix','targetX','targetY'])
        self.assertEqual([k[:2] for k in tracks[-2]['keys']],[[.25,105],[.75,85]])
        self.assertLess(self.call('ai','held.json','contact',{**self.pin,'fps':120})['peak'],1e-6)
        self.assertLess(self.call('ai','held.json','contact',{'pin':row['id'],'fps':120})['peak'],1e-6)
        check = {'id':'p','a':{'target':'hand','point':[0,0]},'b':{'target':'guide','point':[95,85]}}
        audit = {'contacts':[check],'from':.25,'to':.75,'fps':60,'tolerance':.001}
        self.assertTrue(self.call('ai','held.json','see','--audit',audit)['audit']['passed'])
        proof = self.call('ai','held.json','see',{'times':[0,.5,1]},'--compare','hand.json','--sheet','free.png','--brief')
        self.assertEqual(proof['pixels'][::2],[0,0])
        self.assertGreater(proof['pixels'][1],0)
        self.call('undo','held.json')
        undone = read(self.folder/'held.json')
        self.assertEqual(undone['animation'],old['animation'])
        self.assertEqual(undone['rig'],old['rig'])
        self.call('redo','held.json')
        self.assertEqual(read(self.folder/'held.json')['animation'],new['animation'])

    def test_target_cannot_be_moved_by_its_own_pin(self):
        self.pin.update(drawing='hand',target=[140,45],space='svg')
        error = self.call('ai','hand.json','do',{'contact':self.pin},'--apply',fail=True)
        self.assertEqual(error['at'],'contact.move')
        self.assertIn('带动',error['error'])
        self.assertEqual((self.folder/'hand.json').read_bytes(),self.original)
