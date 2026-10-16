"""Authored cache/lifecycle controls only; no compiler, public data or estimator."""
import copy
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import time
import unittest
from unittest.mock import patch
from capture_resume_inputs import parse_deps,path_identity
from resume_contract import (command_words,parse_plan,validate_objects,validate_headers,
                             validate_final_ninja_log,validate_receipts,audit_post_dependencies)
from resume_contract import verify_source_profile
from resume_contract import new_compilation_evidence
from resume_native import run_process,continuation_history_wall
import resume_native
import build_native as native


class ResumeContract(unittest.TestCase):
    def test_plan_requires_exact_unique_pending_outputs_and_original_flags(self):
        cache=Path('/authored-cache')
        compile='/usr/bin/g++ -O1 -g0 -o remaining.o -c source.cpp'
        text="ninja: Entering directory `/authored-cache'\n[1/2] /usr/bin/g++ -O1 -g0 -MD -MT remaining.o -MF remaining.o.d -o remaining.o -c source.cpp\n[2/2] : && /usr/bin/g++ remaining.o -o program && :\n"
        result=parse_plan(text,{'remaining.o':compile},{'remaining.o','program'},cache)
        self.assertEqual(set(result),{'remaining.o','program'})
        for bad in (text.replace('-O1','-O0'),text.replace('remaining.o -c','cached.o -c'),
                    text.replace('[2/2]','[1/2]'),text.replace('program &&','wrong &&'),
                    text+'[3/3] cmake --regenerate\n',text.splitlines()[0]+'\n'):
            with self.assertRaises(ValueError):parse_plan(bad,{'remaining.o':compile},{'remaining.o','program'},cache)
        self.assertNotEqual(command_words(compile),command_words(compile.replace('-g0','-g3')))

    def test_dependency_records_reject_stale_duplicate_or_missing(self):
        text='object.o: #deps 2, deps mtime 123 (VALID)\n    /source.cpp\n    /header.h\n'
        self.assertEqual(parse_deps(text)['object.o']['paths'],['/source.cpp','/header.h'])
        for bad in (text.replace('(VALID)','(STALE)'),text.replace('#deps 2','#deps 3'),
                    text+text,text.replace('/header.h','/source.cpp'),'    /orphan.h\n'):
            with self.assertRaises(ValueError):parse_deps(bad)

    def test_path_identity_detects_bytes_and_component_symlink_change(self):
        with tempfile.TemporaryDirectory() as t:
            root=Path(t);(root/'one').mkdir();(root/'two').mkdir()
            for name in ('one','two'):(root/name/'header').write_bytes(b'authored')
            (root/'alias').symlink_to('one',target_is_directory=True)
            first=path_identity(root/'alias/header')
            self.assertEqual(first['symlinks'],[{'path':str(root/'alias'),'target':'one'}])
            (root/'alias').unlink();(root/'alias').symlink_to('two',target_is_directory=True)
            self.assertNotEqual(path_identity(root/'alias/header'),first)
            before=path_identity(root/'two/header');(root/'two/header').write_bytes(b'changed')
            self.assertNotEqual(path_identity(root/'two/header'),before)

    def test_original_objects_cannot_be_replaced_or_silently_rebuilt(self):
        with tempfile.TemporaryDirectory() as t:
            root=Path(t);object_=root/'cached.o'
            elf=bytes([127,69,76,70,2,1])+bytes(10)+bytes([1,0,62,0]);object_.write_bytes(elf)
            partial={'objects':[{'path':'cached.o','sha256':native.sha(object_),'ninja_start_ms':0,'ninja_end_ms':1,'ninja_command_hash':'abc'}],'remaining_compile_outputs':['pending.o']}
            validate_objects(root,partial)
            (root/'.ninja_log').write_text('# ninja log v5\n0\t1\t42\tcached.o\tabc\n')
            self.assertEqual(validate_final_ninja_log(root,partial,complete=False)['completed_compile_actions'],1)
            with self.assertRaises(ValueError):validate_objects(root,partial,complete=True)
            (root/'extra.o').write_bytes(elf)
            with self.assertRaises(ValueError):validate_objects(root,partial)
            (root/'extra.o').unlink();object_.write_bytes(elf+b'changed')
            with self.assertRaises(ValueError):validate_objects(root,partial)
            (root/'.ninja_log').write_text('# ninja log v5\n5\t6\t42\tcached.o\tabc\n')
            with self.assertRaises(ValueError):validate_final_ninja_log(root,partial,complete=False)

    def test_existing_objects_or_unregistered_bytes_do_not_prove_new_compiler(self):
        with tempfile.TemporaryDirectory() as t:
            root=Path(t);elf=bytes([127,69,76,70,2,1])+bytes(10)+bytes([1,0,62,0])
            (root/'cached.o').write_bytes(elf)
            partial={'objects':[{'path':'cached.o','ninja_start_ms':0,'ninja_end_ms':1,'ninja_command_hash':'old'}],
                     'remaining_compile_outputs':['pending.o']}
            (root/'.ninja_log').write_text('# ninja log v5\n0\t1\t42\tcached.o\told\n')
            self.assertEqual(new_compilation_evidence(root,partial),[])
            (root/'pending.o').write_bytes(elf)
            self.assertEqual(new_compilation_evidence(root,partial),[])
            with (root/'.ninja_log').open('a') as f:f.write('2\t3\t43\tpending.o\tnew\n')
            self.assertEqual([x['path'] for x in new_compilation_evidence(root,partial)],['pending.o'])
            (root/'pending.o').write_bytes(b'incomplete')
            with self.assertRaises(ValueError):new_compilation_evidence(root,partial)

    def test_original_receipt_failures_are_exact_immutable_inputs(self):
        with tempfile.TemporaryDirectory() as t:
            root=Path(t);p=root/'build-attempts/first/receipt.json';p.parent.mkdir(parents=True);p.write_text('{}')
            original={'attempts':[{'attempt':'first','receipt_sha256':native.sha(p)}],'charged_whole_wall_s':858.883}
            self.assertEqual(validate_receipts(root,original),858.883)
            p.write_text('{"status":"passed"}')
            with self.assertRaises(ValueError):validate_receipts(root,original)

    def test_integrated_checkout_cannot_mask_changed_original_cache_hook(self):
        with tempfile.TemporaryDirectory() as t:
            root=Path(t);here=root/'integrated';here.mkdir()
            copied=here/'hook.cmake';original=root/'original-hook.cmake'
            copied.write_text('original');original.write_text('original')
            profile={'owned_files':{'hook.cmake':native.sha(copied)},
                     'absolute_build_inputs':{str(original):native.sha(original)}}
            original.write_text('changed original cache hook')
            native.verify_files(here,profile['owned_files'])
            with self.assertRaisesRegex(ValueError,'Frozen preflight file mismatch'):
                verify_source_profile(here,root,profile,'before')

    def test_current_header_bytes_and_exact_file_set_are_guarded(self):
        with tempfile.TemporaryDirectory() as t:
            root=Path(t);header=root/'header.h';header.write_text('authored')
            closure={'system_roots':[],'system_top':str(root),'system_include_file_set':[str(header)],
                     'files':{str(header):path_identity(header)}}
            validate_headers(closure)
            extra=root/'extra.h';extra.write_text('new')
            with self.assertRaises(ValueError):validate_headers(closure)
            extra.unlink();header.write_text('different')
            with self.assertRaises(ValueError):validate_headers(closure)

    def test_newly_consumed_header_requires_precontinuation_pin(self):
        with tempfile.TemporaryDirectory() as t:
            root=Path(t);source=root/'source';source.mkdir();owned=root/'owned';(owned/'results').mkdir(parents=True)
            header=source/'new.h';header.write_text('original source header')
            (owned/'results/observer-preparation.json').write_text(json.dumps({'instrumented_source_hashes':{'new.h':native.sha(header)}}))
            baseline={'objects':{'cached.o':{'declared_count':1,'object_mtime_ns':1,'status':'VALID','paths':[str(header)]}},
                      'files':{str(header):path_identity(header)}}
            partial={'objects':[{'path':'cached.o'}],'remaining_compile_outputs':['pending.o']}
            text=f'cached.o: #deps 1, deps mtime 1 (VALID)\n    {header}\npending.o: #deps 1, deps mtime 2 (VALID)\n    {header}\n'
            with patch('resume_contract.native.HERE',owned):
                result=audit_post_dependencies(text,root,source,root,baseline,partial,{'files':{}})
                self.assertTrue(result['all_consumed_headers_precontinuation_pinned'])
                self.assertFalse(result['historical_cached_header_attestation'])
                unknown=root/'unfrozen.h';unknown.write_text('unknown')
                with self.assertRaises(ValueError):audit_post_dependencies(text.rsplit(str(header),1)[0]+str(unknown)+'\n',root,source,root,baseline,partial,{'files':{}})
                changed=text.replace('mtime 1','mtime 3')
                with self.assertRaises(ValueError):audit_post_dependencies(changed,root,source,root,baseline,partial,{'files':{}})


class ResumeLifecycle(unittest.TestCase):
    def invoke(self,root,body,seconds=6,on_start=lambda _:None):
        with patch('resume_native.native.MAX_BUILD_BYTES',1024**2):
            return run_process([sys.executable,'-c',body],root/'log',time.monotonic()+seconds,root,os.environ.copy(),on_start)

    def test_history_charges_closed_failures_but_rejects_unknown_wall(self):
        self.assertEqual(continuation_history_wall([{'status':'failed','wall_s':2},{'status':'failed','wall_s':3}]),5)
        for row in ({'status':'pending','wall_s':0},{'status':'failed'},
                    *({'status':'failed','wall_s':x} for x in (True,-1,float('nan'),float('inf')))):
            with self.assertRaises((ValueError,KeyError)):continuation_history_wall([row])
        with self.assertRaises(ValueError):continuation_history_wall([{'status':'failed','wall_s':1e308}]*2)

    def test_actual_child_pid_before_exit_and_nonzero_preserved(self):
        with tempfile.TemporaryDirectory() as t:
            snapshots=[];r=self.invoke(Path(t),'raise SystemExit(7)',on_start=lambda v:snapshots.append(copy.deepcopy(v)))
            self.assertEqual(r['exit_code'],7);self.assertEqual(r['status'],'failed')
            self.assertTrue(snapshots[0]['started']);self.assertIsNone(snapshots[0]['exit_code'])
            self.assertTrue(r['no_children_remaining'])

    def test_deadline_and_log_cap_stop_actual_authored_child(self):
        for body,seconds,cap in [('import time;time.sleep(10)',4.1,1024),('print("x"*10000)',6,128)]:
            with tempfile.TemporaryDirectory() as t,patch('resume_native.native.MAX_LOG_BYTES',cap):
                r=self.invoke(Path(t),body,seconds)
                self.assertEqual(r['status'],'failed');self.assertLessEqual(r['log_bytes'],cap)
                self.assertTrue(r['no_children_remaining'])

    def test_unknown_and_expired_before_spawn_stay_explicit(self):
        with tempfile.TemporaryDirectory() as t:
            r=self.invoke(Path(t),'raise SystemExit(99)',seconds=-1)
            self.assertFalse(r['started']);self.assertIsNone(r['exit_code']);self.assertEqual(r['status'],'failed')

    def test_exit_zero_overrun_cannot_pass(self):
        with tempfile.TemporaryDirectory() as t:
            actual=time.monotonic;done=[];cleanup=native.terminate_group
            def costly(p):
                result=cleanup(p);done.append(True);return result
            with patch('resume_native.native.terminate_group',costly),patch('resume_native.time.monotonic',lambda:actual()+(20 if done else 0)):
                r=self.invoke(Path(t),'pass')
            self.assertEqual(r['exit_code'],0);self.assertFalse(r['within_budget']);self.assertEqual(r['status'],'failed')

    def test_cli_without_release_creates_no_compiler_or_profile_read(self):
        script=Path(__file__).with_name('resume_native.py')
        with tempfile.TemporaryDirectory() as t:
            root=Path(t)
            for _ in range(2):
                r=subprocess.run([sys.executable,str(script),'--external',str(root)],capture_output=True,text=True,timeout=5)
                self.assertEqual(r.returncode,1)
            receipts=[json.loads(x.read_text()) for x in root.glob('resume-attempts/*/receipt.json')]
            self.assertEqual(len(receipts),2)
            for row in receipts:
                self.assertFalse(row['compiler_started']);self.assertEqual(row['processes'],[])
                self.assertFalse(row['public_data_opened']);self.assertEqual(row['original_stage_wall_s'],858.8833693039778)
                self.assertEqual(row['max_separate_stage_s'],600)
                self.assertIsNone(row['prior_separate_stage_wall_s'])
                self.assertIsNone(row['within_budget'])

    def test_actual_main_build_process_callback_does_not_claim_compiler_start(self):
        # Authored main-runner process seams only: no tool or compiler is invoked.
        with tempfile.TemporaryDirectory() as t:
            root=Path(t);here=root/'owned';(here/'results').mkdir(parents=True)
            (here/'resume-freeze.json').write_text(json.dumps({'native_source_freeze_sha256':'authored','pending_commands':{}}))
            partial={'objects':[],'remaining_compile_outputs':[]}
            (here/'results/native-timeout-partial-inventory.json').write_text(json.dumps(partial))
            snapshots=[]
            def authored_process(command,log,deadline,cache,env,on_start):
                on_start({'started':True,'pid':123,'status':'pending','exit_code':None})
                if log.stem=='compile-link':
                    snapshots.append(json.loads(next((root/'resume-attempts').glob('*/receipt.json')).read_text()))
                log.write_text('authored boundary only')
                return {'started':True,'pid':123,'status':'failed' if log.stem=='compile-link' else 'passed',
                        'exit_code':7 if log.stem=='compile-link' else 0,'no_children_remaining':True,'wall_s':0}
            with patch.object(resume_native,'HERE',here),patch.object(sys,'argv',['resume','--external',str(root),'--execute']),\
                 patch.object(resume_native,'verify_source_profile',return_value=(root,root,{},partial,{})),\
                 patch.object(resume_native,'original_group_state',return_value={'live_non_zombie_members':0}),\
                 patch.object(resume_native,'compilation_commands',return_value={}),patch.object(resume_native,'parse_plan',return_value={}),\
                 patch.object(resume_native,'run_process',side_effect=authored_process),\
                 patch.object(resume_native,'new_compilation_evidence',return_value=[]):
                self.assertEqual(resume_native.main(),1)
            self.assertTrue(snapshots[0]['build_process_started'])
            self.assertIsNone(snapshots[0]['compiler_started'])
            final=json.loads(next((root/'resume-attempts').glob('*/receipt.json')).read_text())
            self.assertIsNone(final['compiler_started'])
            self.assertTrue(final['build_process_started'])

if __name__=='__main__':unittest.main()
