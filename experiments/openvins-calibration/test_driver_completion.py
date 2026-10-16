"""Authored cache/source/lifecycle controls only; no real compiler/data/runtime."""
import copy
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest
from unittest.mock import patch
import build_native as native
from capture_resume_inputs import path_identity
from driver_completion_contract import (validate_cache,audit_dependencies,driver_compilation_evidence,
                                        verify_profile,validate_prior_history,DRIVER_OBJECT,DRIVER,LIBRARY)
import complete_driver_native as runner


def elf(kind=1):return bytes([127,69,76,70,2,1])+bytes(10)+kind.to_bytes(2,'little')+(62).to_bytes(2,'little')


class DriverOnlyGuards(unittest.TestCase):
    def fixture(self,root):
        objects=[];records={}
        for i in range(35):
            name=f'cached-{i}.o';(root/name).write_bytes(elf()+bytes([i]))
            objects.append({'path':name,'sha256':native.sha(root/name)})
            records[name]=['0','1','1',name,str(i)]
        (root/LIBRARY).write_bytes(elf(3));records[LIBRARY]=['1','2','2',LIBRARY,'link']
        for name in ('build.ninja','CMakeCache.txt','compile_commands.json','.ninja_deps'):(root/name).write_text(name)
        self.log(root,records)
        baseline={'objects':objects,'library':{'sha256':native.sha(root/LIBRARY)}}
        capture={'cached_action_records':copy.deepcopy(records),'cache_descriptors':{name:native.sha(root/name) for name in ('build.ninja','CMakeCache.txt','compile_commands.json','.ninja_deps','.ninja_log')}}
        return baseline,capture,records

    def log(self,root,records):
        (root/'.ninja_log').write_text('# ninja log v5\n'+''.join('\t'.join(row)+'\n' for row in records.values()))

    def newdriver(self,root,records,link=True):
        (root/DRIVER_OBJECT).parent.mkdir(parents=True,exist_ok=True);(root/DRIVER_OBJECT).write_bytes(elf())
        records[DRIVER_OBJECT]=['0','1','3',DRIVER_OBJECT,'driver']
        if link:(root/DRIVER).write_bytes(elf(3));records[DRIVER]=['1','2','4',DRIVER,'exelink']
        self.log(root,records)

    def test_exact35_and_library_required_before_start(self):
        with tempfile.TemporaryDirectory() as t:
            root=Path(t);baseline,capture,records=self.fixture(root)
            self.assertEqual(validate_cache(root,baseline,capture,'before')['cached_objects_preserved'],35)
            (root/'extra.o').write_bytes(elf())
            with self.assertRaisesRegex(ValueError,'objects'):validate_cache(root,baseline,capture,'before')

    def test_library_relink_or_cached_compile_replacement_rejected(self):
        for which in ('bytes','action','library'):
            with tempfile.TemporaryDirectory() as t:
                root=Path(t);baseline,capture,records=self.fixture(root)
                if which=='bytes':(root/'cached-0.o').write_bytes(elf()+b'new')
                if which=='action':records['cached-0.o'][0]='100';self.log(root,records)
                if which=='library':(root/LIBRARY).write_bytes(elf(3)+b'new')
                with self.assertRaises(ValueError):validate_cache(root,baseline,capture,'failed')

    def test_only_new_driver_compile_and_link_allowed_after_start(self):
        with tempfile.TemporaryDirectory() as t:
            root=Path(t);baseline,capture,records=self.fixture(root);self.newdriver(root,records)
            summary=validate_cache(root,baseline,capture,'after')
            self.assertEqual(summary['new_actions'],sorted([DRIVER_OBJECT,DRIVER]))
            with self.assertRaises(ValueError):validate_cache(root,baseline,capture,'before')
            records['extra']=['1','2','3','extra','x'];self.log(root,records)
            with self.assertRaises(ValueError):validate_cache(root,baseline,capture,'failed')

    def test_real_elf_type_machine_guard_and_missing_action_output(self):
        for bytes_ in (b'bad',elf(3),elf().replace(bytes([62,0]),bytes([183,0]))):
            with tempfile.TemporaryDirectory() as t:
                root=Path(t);baseline,capture,records=self.fixture(root)
                self.newdriver(root,records,False);(root/DRIVER_OBJECT).write_bytes(bytes_)
                with self.assertRaises(ValueError):driver_compilation_evidence(root,capture)
        with tempfile.TemporaryDirectory() as t:
            root=Path(t);baseline,capture,records=self.fixture(root)
            records[DRIVER_OBJECT]=['0','1','2',DRIVER_OBJECT,'x'];self.log(root,records)
            with self.assertRaises(FileNotFoundError):validate_cache(root,baseline,capture,'failed')

    def test_cached_bytes_or_unregistered_driver_bytes_do_not_prove_compiler(self):
        with tempfile.TemporaryDirectory() as t:
            root=Path(t);_,capture,records=self.fixture(root)
            self.assertIsNone(driver_compilation_evidence(root,capture))
            (root/DRIVER_OBJECT).parent.mkdir(parents=True);(root/DRIVER_OBJECT).write_bytes(elf())
            self.assertIsNone(driver_compilation_evidence(root,capture))
            self.newdriver(root,records,False)
            self.assertEqual(driver_compilation_evidence(root,capture)['path'],DRIVER_OBJECT)

    def test_regenerated_descriptor_or_unknown_phase_rejected(self):
        with tempfile.TemporaryDirectory() as t:
            root=Path(t);baseline,capture,records=self.fixture(root)
            (root/'build.ninja').write_text('regenerated')
            with self.assertRaises(ValueError):validate_cache(root,baseline,capture,'after')
            with self.assertRaises(ValueError):validate_cache(root,baseline,capture,'unknown')

    def dependency_fixture(self,root):
        header=root/'source.h';header.write_text('authored header');crt=root/'Scrt1.o';crt.write_bytes(elf())
        cached={'declared_count':1,'object_mtime_ns':1,'status':'VALID','paths':[str(header)]}
        link={'declared_count':1,'object_mtime_ns':2,'status':'VALID','paths':[str(crt)]}
        closure={'compile_records':{'cached.o':cached},'link_records':{LIBRARY:link},
                 'files':{str(p):path_identity(p) for p in (header,crt)}}
        text=f'cached.o: #deps 1, deps mtime 1 (VALID)\n    {header}\n{LIBRARY}: #deps 1, deps mtime 2 (VALID)\n    {crt}\n'
        return closure,text,header,crt

    def test_compile_and_real_link_records_are_separate_and_preserved(self):
        with tempfile.TemporaryDirectory() as t:
            root=Path(t);closure,text,_,_=self.dependency_fixture(root)
            result=audit_dependencies(text,root,closure,root/'source',{},root/'prefix',{},False)
            self.assertEqual((result['compile_records'],result['link_records']),(1,1))
            self.assertFalse(result['historical_link_input_attestation'])
            self.assertFalse(result['historical_cached_header_attestation'])
            with self.assertRaises(ValueError):audit_dependencies(text.split(LIBRARY)[0],root,closure,root/'source',{},root/'prefix',{},False)

    def test_extra_prior_attempt_or_unknown_wall_cannot_disappear_from_budget(self):
        with tempfile.TemporaryDirectory() as t:
            root=Path(t);prior=root/'resume-attempts/old/receipt.json';prior.parent.mkdir(parents=True)
            prior.write_text(json.dumps({'status':'failed','wall_s':2}))
            rows=[{'path':str(prior),'sha256':native.sha(prior)}]
            validate_prior_history(root,rows,2)
            extra=root/'resume-attempts/extra/receipt.json';extra.parent.mkdir(parents=True);extra.write_text('{}')
            with self.assertRaisesRegex(ValueError,'set changed'):validate_prior_history(root,rows,2)
            extra.unlink()
            with self.assertRaisesRegex(ValueError,'Duplicate'):validate_prior_history(root,rows*2,4)
            for wall in (None,True,-1,float('inf')):
                prior.write_text(json.dumps({'status':'failed','wall_s':wall}));rows[0]['sha256']=native.sha(prior)
                with self.assertRaises(ValueError):validate_prior_history(root,rows,2)

    def test_current_only_crt_script_pin_detects_changes(self):
        with tempfile.TemporaryDirectory() as t:
            root=Path(t);closure,text,_,crt=self.dependency_fixture(root);crt.write_bytes(elf()+b'changed')
            with self.assertRaisesRegex(ValueError,'changed'):audit_dependencies(text,root,closure,root/'source',{},root/'prefix',{},False)

    def test_complete_driver_deps_need_current_object_plus_pinned_new_headers(self):
        with tempfile.TemporaryDirectory() as t:
            root=Path(t);closure,text,header,_=self.dependency_fixture(root)
            (root/DRIVER_OBJECT).parent.mkdir(parents=True);(root/DRIVER_OBJECT).write_bytes(elf());(root/DRIVER).write_bytes(elf(3))
            text+=f'{DRIVER_OBJECT}: #deps 1, deps mtime 3 (VALID)\n    {header}\n{DRIVER}: #deps 1, deps mtime 4 (VALID)\n    {root/DRIVER_OBJECT}\n'
            result=audit_dependencies(text,root,closure,root/'source',{},root/'prefix',{},True)
            self.assertEqual((result['compile_records'],result['link_records']),(2,2))
            unknown=root/'unknown.h';unknown.write_text('unknown')
            with self.assertRaisesRegex(ValueError,'lacks'):audit_dependencies(text.rsplit(str(header),1)[0]+str(unknown)+text.rsplit(str(header),1)[1],root,closure,root/'source',{},root/'prefix',{},True)
            # A new linker input that was not pinned before the stage stays unavailable.
            tail=text.rsplit(str(root/DRIVER_OBJECT),1)[0]+str(unknown)+'\n'
            with self.assertRaisesRegex(ValueError,'lacks'):audit_dependencies(tail,root,closure,root/'source',{},root/'prefix',{},True)

    def test_new_original_source_and_prefix_headers_require_exact_pins(self):
        with tempfile.TemporaryDirectory() as t:
            root=Path(t);closure,text,_,_=self.dependency_fixture(root)
            for bucket in ('source','prefix'):(root/bucket).mkdir();(root/bucket/'new.h').write_text(bucket)
            (root/DRIVER_OBJECT).parent.mkdir(parents=True);(root/DRIVER_OBJECT).write_bytes(elf())
            text+=f'{DRIVER_OBJECT}: #deps 2, deps mtime 3 (VALID)\n    {root}/source/new.h\n    {root}/prefix/new.h\n'
            result=audit_dependencies(text,root,closure,root/'source',{'new.h':native.sha(root/'source/new.h')},root/'prefix',{'new.h':native.sha(root/'prefix/new.h')},False)
            self.assertEqual(result['compile_records'],2)
            with self.assertRaises(ValueError):audit_dependencies(text,root,closure,root/'source',{},root/'prefix',{},False)


class DriverLifecycle(unittest.TestCase):
    def test_without_release_no_profile_or_native_process_is_opened(self):
        script=Path(__file__).with_name('complete_driver_native.py')
        with tempfile.TemporaryDirectory() as t:
            root=Path(t)
            completed=subprocess.run([sys.executable,str(script),'--external',str(root)],capture_output=True,text=True,timeout=5)
            self.assertEqual(completed.returncode,1)
            receipt=json.loads(next(root.glob('driver-attempts/*/receipt.json')).read_text())
            self.assertEqual(receipt['processes'],[]);self.assertFalse(receipt['compiler_started'])
            self.assertFalse(receipt['public_data_opened']);self.assertEqual(receipt['max_separate_stage_s'],240)
            self.assertEqual(receipt['prior_charged_stage_wall_s'],1388.4828875899839)
            self.assertIsNone(receipt['within_budget'])

    def test_started_build_is_not_compiler_evidence_and_cleanup_false_cannot_be_erased(self):
        with tempfile.TemporaryDirectory() as t:
            root=Path(t);here=root/'owned';(here/'results').mkdir(parents=True)
            (here/'driver-completion-freeze.json').write_text(json.dumps({'native_source_freeze_sha256':'original'}))
            (here/'results/resume-actual-partial-artifacts.json').write_text('{}')
            snapshots=[]
            def boundary(command,log,deadline,cache,env,on_start):
                on_start({'started':True,'pid':123,'status':'pending','exit_code':None})
                log.write_text('authored seam only')
                if log.stem=='driver-compile-link':snapshots.append(json.loads(next(root.glob('driver-attempts/*/receipt.json')).read_text()))
                return {'started':True,'status':'failed' if log.stem=='driver-compile-link' else 'passed',
                        'no_children_remaining':log.stem!='driver-compile-link','exit_code':7 if log.stem=='driver-compile-link' else 0}
            capture={'pending_commands':{}};returned=(root,root,{},capture,{}, {})
            with patch.object(runner,'HERE',here),patch.object(sys,'argv',['driver','--external',str(root),'--execute']),\
                 patch.object(runner,'verify_profile',return_value=returned),patch.object(runner,'original_group_state',return_value={'live_non_zombie_members':0}),\
                 patch.object(runner,'compilation_commands',return_value={}),patch.object(runner,'parse_plan',return_value={}),\
                 patch.object(runner,'run_process',side_effect=boundary),patch.object(runner,'driver_compilation_evidence',return_value=None):
                self.assertEqual(runner.main(),1)
            self.assertTrue(snapshots[0]['build_process_started']);self.assertIsNone(snapshots[0]['compiler_started'])
            receipt=json.loads(next(root.glob('driver-attempts/*/receipt.json')).read_text())
            self.assertFalse(receipt['no_children_remaining']);self.assertIsNone(receipt['compiler_started'])

    def test_parser_call_exception_keeps_cleanup_unknown_after_successful_postdeps(self):
        with tempfile.TemporaryDirectory() as t:
            root=Path(t);here=root/'owned';(here/'results').mkdir(parents=True)
            (here/'driver-completion-freeze.json').write_text(json.dumps({'native_source_freeze_sha256':'original'}))
            (here/'results/resume-actual-partial-artifacts.json').write_text('{}')
            (here/'results/dependency-audit.json').write_text(json.dumps({'resolved_elf_closure':{}}))
            (here/'results/observer-preparation.json').write_text(json.dumps({'instrumented_source_hashes':{}}))
            prefix=root/'prefix.json';prefix.write_text(json.dumps({'files':{}}))
            (here/'results/prefix-files-freeze.json').write_text(json.dumps({'external_inventory':str(prefix)}))
            (root/DRIVER).write_text('authored placeholder never executed');(root/LIBRARY).write_text('authored library')
            names=[]
            def boundary(command,log,deadline,cache,env,on_start):
                names.append(log.stem);on_start({'started':True,'pid':123,'status':'pending','exit_code':None})
                log.write_text('{"manager_and_initializer_guessed_K":true,"no_sensors_opened":true}')
                return {'started':True,'status':'passed','no_children_remaining':True,'exit_code':0}
            preparation={'seed_configs':[{'directory':str(root),'focal_fraction':.25,'refine':False} for _ in range(6)]}
            returned=(root,root,preparation,{'pending_commands':{}},{},{})
            with patch.object(runner,'HERE',here),patch.object(sys,'argv',['driver','--external',str(root),'--execute']),\
                 patch.object(runner,'verify_profile',return_value=returned),patch.object(runner,'original_group_state',return_value={'live_non_zombie_members':0}),\
                 patch.object(runner,'compilation_commands',return_value={}),patch.object(runner,'parse_plan',return_value={}),\
                 patch.object(runner,'run_process',side_effect=boundary),patch.object(runner,'driver_compilation_evidence',return_value={'path':DRIVER_OBJECT}),\
                 patch.object(runner,'validate_cache',return_value={}),patch.object(runner.native,'actual_loaded_libraries',return_value={}),\
                 patch.object(runner,'run_controls',side_effect=OSError('authored final receipt failure')),patch.object(runner,'audit_dependencies',return_value={}):
                self.assertEqual(runner.main(),1)
            receipt=json.loads(next(root.glob('driver-attempts/*/receipt.json')).read_text())
            self.assertIn('post-deps',names);self.assertTrue(receipt['parser_control_intent'])
            self.assertNotIn('authored_native_controls',receipt);self.assertIsNone(receipt['no_children_remaining'])
            self.assertEqual(receipt['status'],'failed')

if __name__=='__main__':unittest.main()
