"""Authored admission/plan controls; no compiler, cached binary or data execution."""
import hashlib
import json
from pathlib import Path
import tempfile
import unittest
from backend_plan import plan,DEFAULT_OUTPUT
from build_backend import dependencies
from verify_runtime_context import check


class BackendControls(unittest.TestCase):
    def test_every_actual_output_is_fresh_and_separate_from_original_cache(self):
        declaration=plan()
        self.assertEqual(len(declaration['jobs']),11)
        for job in declaration['jobs']:
            command=job['command'];output=Path(command[command.index('-o')+1])
            self.assertTrue(output.is_relative_to(DEFAULT_OUTPUT/'build'))
            if '-MF' in command:self.assertTrue(Path(command[command.index('-MF')+1]).is_relative_to(DEFAULT_OUTPUT/'build'))
        self.assertEqual(declaration['build_budget_s'],900)

    def test_real_estimator_reactor_and_separate_callback_are_rebuilt_for_both_targets(self):
        jobs={j['name']:j['command'] for j in plan()['jobs']}
        for target in ('native','wasm'):
            for name,source in (('estimator','sqrt_keypoint_vio.cpp'),('reactor','reactor.cpp'),('residual-bridge','residual_bridge.cpp')):
                command=jobs[target+'-'+name]
                self.assertEqual(command[command.index('-c')+1],str(DEFAULT_OUTPUT/'port'/source))
                self.assertIn('-O1',command)
            self.assertIn(str(DEFAULT_OUTPUT/'build'/(target+'-residual-bridge.o')),jobs[target+'-link'])

    def inputs(self,directory):
        cal=directory/'calibration.json';config=directory/'config.json'
        cal.write_bytes(b'{"authored":1}');config.write_bytes(b'{"authored":2}')
        receipt={'status':'passed','compiled_artifacts_complete':True,'runtime_context':{
            'calibration':{'sha256':hashlib.sha256(cal.read_bytes()).hexdigest()},
            'config':{'sha256':hashlib.sha256(config.read_bytes()).hexdigest()},'image_processing_identity':'authored-100x100'}}
        raw=json.dumps(receipt).encode()
        return cal,config,raw,hashlib.sha256(raw).hexdigest()

    def test_exact_actual_file_binding_is_usable_but_never_physical_qualification(self):
        with tempfile.TemporaryDirectory() as value:
            cal,config,raw,digest=self.inputs(Path(value))
            result=check(raw,digest,cal,config,'authored-100x100')
            self.assertTrue(result['matched_build_context']);self.assertFalse(result['physical_calibration_qualified'])

    def test_changed_file_and_processing_scope_are_rejected(self):
        with tempfile.TemporaryDirectory() as value:
            cal,config,raw,digest=self.inputs(Path(value))
            with self.assertRaises(ValueError):check(raw,digest,cal,config,'other-scope')
            cal.write_bytes(b'{"authored":3}')
            with self.assertRaises(ValueError):check(raw,digest,cal,config,'authored-100x100')

    def test_failed_or_unbound_build_receipt_cannot_admit_future_runtime(self):
        with tempfile.TemporaryDirectory() as value:
            cal,config,raw,digest=self.inputs(Path(value))
            with self.assertRaises(ValueError):check(raw,'0'*64,cal,config,'authored-100x100')
            for status,complete in (('failed',True),('passed','true'),('pending',False)):
                parsed=json.loads(raw);parsed.update(status=status,compiled_artifacts_complete=complete)
                bad=json.dumps(parsed).encode()
                with self.assertRaises(ValueError):check(bad,hashlib.sha256(bad).hexdigest(),cal,config,'authored-100x100')

    def test_actual_make_dependency_wrapping_and_escaped_space_parse(self):
        with tempfile.TemporaryDirectory() as value:
            dep=Path(value)/'actual.d';dep.write_text('fresh.o: /a/header.h \\\n /a/source.cpp /a/with\\ space.hpp\n')
            self.assertEqual(dependencies(dep),{'/a/header.h','/a/source.cpp','/a/with space.hpp'})


if __name__=='__main__':unittest.main()
