"""Small read-only/fake-clock controls; never invoke the APK wrapper or SDK."""
import ast
import hashlib
import json
from pathlib import Path
import subprocess
import tempfile
import time
import types

COMMIT = '4dd062907ecd8df7c6a4c9fae5d9e236845740c1'
REPO = Path('/workspace/scratch/indoor-runtime')
NATIVE = Path('/workspace/scratch/indoor-native-apk')
PREFIX = 'docs/research/generic-native-apk-build/'
EXPECTED = '78d5382d54ded4e843e55ff400a20019808d4959a8329e7a509f77ac354789ad'


def frozen(name):
    return subprocess.check_output(['git', 'show', COMMIT + ':' + PREFIX + name], cwd=REPO, timeout=10)


def run():
    began = time.monotonic()
    source = frozen('run.py')
    assert hashlib.sha256(source).hexdigest() == EXPECTED
    tree = ast.parse(source)
    main = next(n for n in tree.body if isinstance(n, ast.FunctionDef) and n.name == 'main')
    caps = next(n for n in tree.body if isinstance(n, ast.Assign) and any(isinstance(t, ast.Name) and t.id == 'CAPS' for t in n.targets))
    env = {'__builtins__': __builtins__}
    exec(compile(ast.Module(body=[caps], type_ignores=[]), '<frozen-caps>', 'exec'), env)
    checks = []

    # Actual read-only Git operation used by identities(), with the actual template paths.
    template = json.loads(frozen('template.json'))
    dirty = subprocess.check_output(['git', 'status', '--porcelain', '--untracked-files=all', '--', *template['source_guard_paths']], cwd=NATIVE, text=True, timeout=15)
    rows = dirty.splitlines()
    assert rows and all(row.startswith('?? apps/mobile/modules/') and '/android/build/' in row for row in rows)
    checks.append({'name': 'preserved-generated-output-rejected', 'observed': len(rows),
                   'reason': 'Actual identities() line79 rejects this nonempty output; no cache was modified.'})

    # Execute the exact final cap-check/publication/return AST with a fake slow publication.
    outer = next(n for n in main.body if isinstance(n, ast.Try))
    final_check = next(n for n in outer.finalbody if isinstance(n, ast.If) and 'sum(CAPS.values())' in ast.unparse(n.test))
    final_publish = outer.finalbody[-1]
    clock = [1589.9]
    result = {'status': 'passed-build-and-inspection-not-guest', 'resources': {'failure': None}}
    printed = []
    def publish():
        clock[0] += .3
    local = dict(env, time=types.SimpleNamespace(monotonic=lambda: clock[0]), result=result,
                 start=0, thread=None, publish=publish, json=json, out=Path('/fake/no-io'),
                 print=lambda value, **_: printed.append(json.loads(value)))
    fn = ast.FunctionDef(name='terminal', args=ast.arguments(posonlyargs=[], args=[], kwonlyargs=[], kw_defaults=[], defaults=[]),
                         body=[final_check, final_publish, *main.body[-2:]], decorator_list=[])
    exec(compile(ast.fix_missing_locations(ast.Module(body=[fn], type_ignores=[])), '<frozen-terminal>', 'exec'), local)
    code = local['terminal']()
    assert code == 0 and printed[-1]['elapsed_s_lower_bound'] > sum(env['CAPS'].values())
    checks.append({'name': 'post-write-whole-cap-overrun-returns-success', 'return_code': code,
                   'terminal_elapsed_s': printed[-1]['elapsed_s_lower_bound'], 'declared_cap_s': 1590,
                   'meaning': 'Fake clock/publication only; no1590-second wait or real receipt mutation.'})

    # Execute the actual prebuild phase block. Its final identity rehash has no phase-cap check.
    first = next(i for i, n in enumerate(outer.body) if isinstance(n, ast.Assign) and ast.unparse(n.targets[0]) == 'stage[0]' and isinstance(n.value, ast.Constant) and n.value.value == 'prebuild')
    last = next(i for i in range(first, len(outer.body)) if isinstance(outer.body[i], ast.Assign) and ast.unparse(outer.body[i].targets[0]) == 'stage[0]' and isinstance(outer.body[i].value, ast.Constant) and outer.body[i].value.value == 'build')
    clock = [0]
    config = {'android': {'package': 'com.kalvoe.walkthu.indoor'}, 'extra': {'walkthuIndoorSelfTest': True, 'walkthuIndoorAndroidBuild': True}, 'runtimeVersion': {'policy': 'fingerprint'}}
    class Log:
        def __init__(self, value): self.value = value
        def read_text(self): return json.dumps(self.value)
    def command(label, *_):
        clock[0] += 50
        return Log(config if label == 'public-config' else ['required-module'])
    def identities(): clock[0] += 31
    local = dict(env, time=types.SimpleNamespace(monotonic=lambda: clock[0]), stage=['admission'],
                 command=command, identities=identities, ROOT=NATIVE, node='/fake/node',
                 json=json, plan={'required_native_modules': ['required-module']})
    exec(compile(ast.Module(body=outer.body[first:last], type_ignores=[]), '<frozen-prebuild>', 'exec'), local)
    assert clock[0] == 181 and local['deadline'] == 180
    checks.append({'name': 'prebuild-post-command-identities-exceeds-phase-cap', 'elapsed_s': clock[0], 'declared_phase_cap_s': 180,
                   'meaning': 'Exact phase AST; fake commands and source rehash, no processes launched.'})

    # Positive control: the actual helper loader executes verified bytes and rejects drift.
    loader = next(n for n in tree.body if isinstance(n, ast.FunctionDef) and n.name == 'loaded')
    local = {'Path': Path, 'hashlib': hashlib, 'types': types}
    exec(compile(ast.Module(body=[loader], type_ignores=[]), '<frozen-loader>', 'exec'), local)
    with tempfile.TemporaryDirectory(prefix='apk-wrapper-review-', dir='/tmp') as directory:
        path = Path(directory)/'benign.py'
        path.write_bytes(b'VALUE = 7\n')
        entry = {'path': str(path), 'sha256': hashlib.sha256(path.read_bytes()).hexdigest()}
        assert local['loaded'](entry, 'benign_review').VALUE == 7
        path.write_bytes(b'raise RuntimeError("must not execute")\n')
        try: local['loaded'](entry, 'changed_review')
        except ValueError: pass
        else: raise AssertionError('Changed helper was executed')
    checks.append({'name': 'verified-same-byte-loader-positive-and-drift', 'passed': True})
    return {'schema': 'walkthu-generic-apk-wrapper-review-controls/v1', 'source_commit': COMMIT,
            'wrapper_sha256': EXPECTED, 'controls': checks, 'wall_s': time.monotonic()-began,
            'build_sdk_guest_executed': False, 'product_files_changed': False,
            'interpretation': 'Reproduced wrapper defects plus one positive loader control; not application/build success.'}


if __name__ == '__main__':
    print(json.dumps(run(), indent=2))
