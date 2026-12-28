"""Bounded, atomic export status and failures without a browser or external encoder."""
import errno
import json
import os
import sys
import tempfile
import threading
import unittest
from pathlib import Path
from unittest.mock import patch
from export_media import export
from export_progress import ExportProgress,read_progress
from export_movie import _encode


class ProgressTest(unittest.TestCase):
    def setUp(self):
        work=tempfile.TemporaryDirectory()
        self.addCleanup(work.cleanup)
        self.work=Path(work.name)
        self.project=self.work/'source.json'
        self.project.write_text('{}')
        self.output=self.work/'take.mp4'
        self.status=self.work/'progress.json'

    def read(self):
        return json.loads(self.status.read_bytes())

    def progress(self):
        return ExportProgress(self.status,self.project,self.output)

    def test_exclusive(self):
        for path in [self.project,self.output,self.output/'info.json',self.work]:
            with self.assertRaises(ValueError):ExportProgress(path,self.project,self.output)
        self.status.write_bytes(b'kept')
        with self.assertRaises(FileExistsError):self.progress()
        self.assertEqual(self.status.read_bytes(),b'kept')
        self.assertEqual(self.project.read_bytes(),b'{}')
        self.assertFalse(self.output.exists())

    def test_replaced_by_another_writer(self):
        current=self.progress()
        unrelated=self.work/'other'
        unrelated.write_bytes(b'unrelated')
        os.replace(unrelated,self.status)
        with self.assertRaises(FileExistsError):current.update('render',1,2)
        self.assertEqual(self.status.read_bytes(),b'unrelated')

    def test_reader_reopens_after_temporary_lock(self):
        snapshots=[PermissionError('busy'),b'{"phase":"render","frame":99}']
        with patch.object(Path,'read_bytes',side_effect=snapshots):
            self.assertEqual(read_progress(self.status)['frame'],99)

    def test_atomic_reader_under_contention(self):
        report=self.progress()
        stop=threading.Event()
        received=[];failures=[]
        def poll():
            while not stop.is_set():
                try:received.append(read_progress(self.status)['frame'])
                except Exception as exc:
                    failures.append(exc)
                    return
                stop.wait(.001)
        watcher=threading.Thread(target=poll)
        watcher.start()
        try:
            with patch('export_progress.UPDATE_SECONDS',0),report:
                for i in range(1,81):report.update('render',i,80)
        finally:
            stop.set()
            watcher.join()
        self.assertFalse(failures)
        self.assertTrue(received and received==sorted(received))
        self.assertEqual(read_progress(self.status)['percent'],100)

    def test_transient_reader_lock_and_replacement_race(self):
        report=self.progress()
        real_replace=os.replace
        def locked_once(temp,path):
            calls.append(path)
            if len(calls)==1:raise PermissionError('reader')
            real_replace(temp,path)
        calls=[]
        with patch('export_progress.os.replace',locked_once):
            report.update('render',1,8)
        self.assertEqual(len(calls),2)
        self.assertEqual(self.read()['frame'],1)
        other=self.work/'other.json'
        other.write_bytes(b'untouched')
        def competed(temp,path):
            real_replace(other,path)
            raise PermissionError('reader')
        with patch('export_progress.os.replace',competed):
            with self.assertRaises(FileExistsError):report.update('publish')
        self.assertEqual(self.status.read_bytes(),b'untouched')

    def test_rate_completion_and_timing(self):
        with patch('export_progress.monotonic',return_value=0) as now,self.progress() as report:
            self.assertEqual(self.read()['phase'],'loading')
            report.update('render',0,5)
            now.return_value=.1
            report.update('render',1,5)
            self.assertEqual(self.read()['frame'],0)
            now.return_value=.3
            report.update('render',4,5)
            self.assertEqual(self.read()['elapsedMs'],300)
            self.assertEqual(self.read()['frame'],4)
            report.update('render',5,5)
            for step in ['encode','publish']:
                report.update(step)
                self.assertLess(self.read()['percent'],100)
                self.assertEqual(self.read()['frame'],5)
        self.assertEqual(self.read()['phase'],'done')
        self.assertEqual(self.read()['percent'],100)

    def test_write_failure_keeps_previous_complete_status(self):
        report=self.progress()
        before=self.status.read_bytes()
        with patch('export_progress.json.dump',side_effect=OSError(errno.ENOSPC,'模拟磁盘已满')):
            with self.assertRaises(OSError):report.update('render',1,2)
        self.assertEqual(self.status.read_bytes(),before)
        self.assertEqual(set(self.work.iterdir()),{self.project,self.status})
        with self.assertRaisesRegex(OSError,'磁盘已满'):
            with report:
                report.update('publish')
                raise OSError(errno.ENOSPC,'模拟磁盘已满')
        self.assertEqual(self.read()['phase'],'failed')
        self.assertLess(self.read()['percent'],100)
        self.assertIn('磁盘已满',self.read()['error'])

    def test_invalid_source_short_error(self):
        self.project.write_bytes(b'{')
        with self.assertRaises(json.JSONDecodeError):
            export(self.project,self.output,{'format':'mp4','progress':self.status})
        state=self.read()
        self.assertEqual(state['phase'],'failed')
        self.assertLessEqual(len(state['error']),240)
        self.assertFalse(self.output.exists())

    def test_finished_conversion_counts_frames(self):
        source=self.work/'in.mp4'
        with patch('spine_media.export_finished',return_value={'frames':8}) as finish:
            export(source,self.output,{'format':'spine-frames','progress':self.status})
        self.assertEqual(self.read()['frames'],8)
        self.assertEqual(self.read()['frame'],8)
        finish.assert_called_once_with(source,self.output)

    def test_closed_encoder_pipe_reports_original_failure(self):
        cmd=[sys.executable,'-c',"import sys;sys.stderr.write('No space left on device');sys.exit(73)"]
        with self.assertRaisesRegex(RuntimeError,'No space left on device'):
            with self.progress() as report:
                report.update('render',0,25)
                _encode(cmd,self.work,(bytes(1024*128) for _ in range(25)),25,report.update)
        self.assertEqual(self.read()['phase'],'failed')
        self.assertIn('73',self.read()['error'])
        self.assertFalse(self.output.exists())

    def test_short_or_long_stream(self):
        cmd=[sys.executable,'-c','import sys;sys.stdin.buffer.read()']
        for stream in [[],[b''],[b'a',b'b']]:
            with self.assertRaises(ValueError):_encode(cmd,self.work,stream,1,lambda *_:None)

    def test_cancel_releases_encoder(self):
        def bad_frame():
            yield b'a'
            raise KeyboardInterrupt()
        cmd=[sys.executable,'-c','import sys;sys.stdin.buffer.read()']
        with self.assertRaises(KeyboardInterrupt):
            with self.progress() as report:
                _encode(cmd,self.work,bad_frame(),2,report.update)
        self.assertEqual(self.read()['phase'],'failed')
        self.assertEqual(self.read()['error'],'KeyboardInterrupt')
