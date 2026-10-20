"""Actual v3 runner binding policy plus tiny Node CLI integration controls."""
import ast
import copy
import json
import os
from pathlib import Path
import subprocess
import sys
import unittest

ROOT = Path(__file__).resolve().parent
tree = ast.parse((ROOT / 'run-final-integrated-bridge.py').read_text())
function = next(row for row in tree.body if isinstance(row, ast.FunctionDef) and row.name == 'bridge_policy')
scope = {'Path': Path}
exec(compile(ast.Module(body=[function], type_ignores=[]), '<actual-runner-policy>', 'exec'), scope)
policy = scope['bridge_policy']


class Policy(unittest.TestCase):
    def setUp(self):
        self.plan = {'root': '/tmp/owned-app', 'next_output': '/dev/shm/owned-namespace/next'}
        self.proof = {
            'sourceRoot': self.plan['root'], 'logicalLink': '/tmp/owned-app/apps/web/.next',
            'nextPath': self.plan['next_output'], 'namespace': '/dev/shm/owned-namespace',
            'bridgePath': '/dev/shm/owned-namespace/node_modules',
            'installedPath': '/tmp/owned-app/node_modules',
            'bridge': {'raw': '/tmp/owned-app/node_modules', 'resolved': '/tmp/owned-app/node_modules'},
        }
        self.observation = {'held': True, 'next': {'symlinksNotFollowed': 0}}

    def test_exact_actual_root_and_output_policy_passes(self):
        self.assertTrue(policy(self.proof, self.plan, self.observation))

    def test_fixture_or_different_source_root_refused(self):
        self.proof['sourceRoot'] = '/tmp/different-root'
        with self.assertRaises(AssertionError):
            policy(self.proof, self.plan, self.observation)

    def test_non_application_logical_link_refused(self):
        self.proof['logicalLink'] = '/tmp/owned-app/fixture.logical.next'
        with self.assertRaises(AssertionError):
            policy(self.proof, self.plan, self.observation)

    def test_wrong_child_namespace_or_bridge_location_refused(self):
        for field in ['nextPath', 'namespace', 'bridgePath', 'installedPath']:
            changed = copy.deepcopy(self.proof)
            changed[field] += '-wrong'
            with self.assertRaises(AssertionError):
                policy(changed, self.plan, self.observation)

    def test_wrong_raw_or_resolved_installed_alias_refused(self):
        for field in ['raw', 'resolved']:
            changed = copy.deepcopy(self.proof)
            changed['bridge'][field] = '/external/node_modules'
            with self.assertRaises(AssertionError):
                policy(changed, self.plan, self.observation)

    def test_unknown_internal_output_link_refused(self):
        self.observation['next']['symlinksNotFollowed'] = 1
        with self.assertRaises(AssertionError):
            policy(self.proof, self.plan, self.observation)

    def test_missing_unknown_or_failed_observation_not_promoted(self):
        for observed in [{}, {'held': False}, {'held': True, 'next': {}}, {'held': True, 'next': {'symlinksNotFollowed': None}}]:
            with self.assertRaises((AssertionError, KeyError)):
                policy(self.proof, self.plan, observed)

    def test_node_cli_capture_verify_and_retarget_refusal(self):
        node = os.environ['WALKTHU_BRIDGE_NODE']
        output = Path(os.environ['WALKTHU_BRIDGE_POLICY_OUTPUT'])
        source = '/tmp/walkthu-final-current-source-20261018-a'
        fixture = Path('/dev/shm/walkthu-output-bridge-controls-20261018-a/fixtures/bridge-green')
        cli = str(ROOT / 'output-bridge-cli.mjs')
        raw = subprocess.check_output([node, cli, 'capture', source, str(fixture / 'namespace'), str(fixture / 'logical.next')], timeout=3)
        proof = output / 'cli-authored-proof.json'
        proof.write_bytes(raw)
        observed = json.loads(subprocess.check_output([node, cli, 'verify', str(proof)], timeout=3))
        self.assertTrue(observed['held'])
        changed = json.loads(raw)
        changed['bridge']['raw'] = '/external/node_modules'
        wrong = output / 'cli-authored-wrong-proof.json'
        wrong.write_text(json.dumps(changed))
        result = subprocess.run([node, cli, 'verify', str(wrong)], stdout=subprocess.PIPE, stderr=subprocess.PIPE, timeout=3)
        self.assertNotEqual(result.returncode, 0)
        (output / 'cli-refusal.stderr.txt').write_bytes(result.stderr)


if __name__ == '__main__':
    unittest.main()
