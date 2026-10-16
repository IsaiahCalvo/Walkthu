"""Bounded authored controls for the reviewed wrapper; no main/build/SDK entry."""
import ast
import hashlib
import json
from pathlib import Path
import signal
import subprocess
import tempfile
import time
import types

HERE = Path(__file__).resolve().parent
WRAPPER = HERE.parent/'generic-native-apk-build/run.py'
NATIVE = Path('/workspace/scratch/indoor-native-apk')


def run():
    started = time.monotonic()
    body = WRAPPER.read_bytes()
    tree = ast.parse(body)
    names = {'START', 'CAPS', 'PRESERVED_GENERATED', 'SDK_OVERRIDES'}
    functions = {'sha', 'source_status', 'safe_environment', 'phase_end', 'terminal_observation'}
    selected = [n for n in tree.body if
                (isinstance(n, (ast.Import, ast.ImportFrom))) or
                (isinstance(n, ast.Assign) and any(isinstance(t, ast.Name) and t.id in names for t in n.targets)) or
                (isinstance(n, ast.FunctionDef) and n.name in functions)]
    env = {}
    exec(compile(ast.Module(body=selected, type_ignores=[]), '<reviewed-wrapper-functions>', 'exec'), env)
    controls = []
    def record(name): controls.append({'name': name, 'passed': True})
    git = '/usr/bin/git'
    paths = ['apps/mobile/modules', 'apps/mobile/src']
    assert not env['source_status'](NATIVE, git, paths)
    record('actual631-preserved-generated-files-allowed-read-only')
    with tempfile.TemporaryDirectory(prefix='apk-wrapper-fix-controls-', dir='/tmp') as directory:
        root = Path(directory)
        def call(*args):
            return subprocess.run([git, *args], cwd=root, check=True, capture_output=True, timeout=5)
        call('init', '-q')
        source = root/'apps/mobile/src/owned.ts'
        source.parent.mkdir(parents=True)
        source.write_text('export const owned = true;\n')
        tracked_build = root/env['PRESERVED_GENERATED'][0]/'tracked.txt'
        tracked_build.parent.mkdir(parents=True)
        tracked_build.write_text('tracked build-path sentinel\n')
        call('add', '.')
        call('-c', 'user.name=Authored control', '-c', 'user.email=control@example.invalid', 'commit', '-qm', 'Authored fixture')
        for folder in env['PRESERVED_GENERATED']:
            generated = root/folder/'nested/output.bin'
            generated.parent.mkdir(parents=True, exist_ok=True)
            generated.write_bytes(b'authored-generated')
        assert not env['source_status'](root, git, paths)
        record('exact-four-generated-directories-allowed')
        unexpected = root/'apps/mobile/src/new.ts'
        unexpected.write_text('unexpected source\n')
        assert env['source_status'](root, git, paths)
        unexpected.unlink()
        record('unexpected-untracked-real-source-rejected')
        sibling = root/'apps/mobile/modules/another/android/build/new.kt'
        sibling.parent.mkdir(parents=True)
        sibling.write_text('unexpected fifth module\n')
        assert env['source_status'](root, git, paths)
        sibling.unlink()
        record('fifth-module-generated-path-not-blanket-exempt')
        tracked_build.write_text('changed tracked file\n')
        assert env['source_status'](root, git, paths)
        record('tracked-change-even-inside-exempt-build-rejected')

        # Values are authored sentinels, never inherited secrets or printed.
        for key in env['SDK_OVERRIDES']:
            for origin in ('inherited', 'declared'):
                inherited, declared = {'PATH': '/authored/bin'}, {}
                (inherited if origin == 'inherited' else declared)[key] = 'authored-sentinel'
                try: env['safe_environment'](inherited, declared, '/pinned/bin/node', '--max-old-space-size=2048')
                except ValueError: pass
                else: raise AssertionError('SDK override admitted')
                record(key.lower()+'-'+origin+'-blocked')
        safe = env['safe_environment']({'PATH':'/authored/bin'}, {'CI':'1'}, '/pinned/bin/node', '--max-old-space-size=2048')
        assert safe['PATH']=='/pinned/bin:/authored/bin' and safe['NODE_OPTIONS']=='--max-old-space-size=2048'
        record('normal-pinned-environment-preserved')

        receipt = root/'fake-receipt.json'
        receipt.write_text('{"status":"passed-build-and-inspection-not-guest"}\n')
        result = {'status':'passed-build-and-inspection-not-guest'}
        env['START'] = 0
        clock = [1590.2]
        env['time'] = types.SimpleNamespace(monotonic=lambda: clock[0])
        observed = env['terminal_observation'](result, receipt, [], False)
        assert observed['status']=='failed' and not observed['within_whole_cap']
        record('late-final-publication-terminal-failed')
        clock[0] = 1590
        assert env['terminal_observation'](result, receipt, [], False)['status']=='failed'
        record('exact-whole-cap-not-accepted')
        clock[0] = 10
        assert env['terminal_observation'](result, receipt, [], False)['status']=='passed-build-and-inspection-not-guest'
        assert env['terminal_observation'](result, receipt, [{'pid':999999}], False)['status']=='failed'
        assert env['terminal_observation'](result, receipt, [], True)['status']=='failed'
        record('terminal-requires-cleanup-and-no-abort')
        clock[0] = 181
        try: env['phase_end'](180)
        except TimeoutError: pass
        else: raise AssertionError('Post-command phase work overran')
        record('post-command-identity-work-counted-in-phase')

        # Run the actual nested command() with a fake child that exits0 on TERM.
        # No process is launched; the log and all fake events are authored.
        main = next(n for n in tree.body if isinstance(n, ast.FunctionDef) and n.name=='main')
        command = next(n for n in main.body if isinstance(n, ast.FunctionDef) and n.name=='command')
        class Child:
            pid = 999999
            code = None
            def poll(self): return self.code
        fake = Child()
        sent = []
        def killpg(pid, number):
            sent.append(number)
            fake.code = 0
        function = ast.FunctionDef(name='exercise', args=ast.arguments(posonlyargs=[], args=[], kwonlyargs=[], kw_defaults=[], defaults=[]),
                                   body=[ast.Assign(targets=[ast.Name(id='child', ctx=ast.Store())], value=ast.Constant(None)), command,
                                         ast.Return(value=ast.Name(id='command', ctx=ast.Load()))], decorator_list=[])
        local = dict(env, ROOT=root, out=root, stage=['prebuild'], result={'phases':{}}, publish=lambda:None,
                     guard=lambda:None, abort=types.SimpleNamespace(is_set=lambda:False), env={},
                     subprocess=types.SimpleNamespace(Popen=lambda *a, **k:fake, STDOUT=-2),
                     os=types.SimpleNamespace(killpg=killpg), signal=signal,
                     cleanup=types.SimpleNamespace(cleanup=lambda *a: {'remaining':[]}))
        clock[0] = 160
        local['time'] = types.SimpleNamespace(monotonic=lambda:clock[0], sleep=lambda _:None)
        exec(compile(ast.fix_missing_locations(ast.Module(body=[function], type_ignores=[])), '<actual-command-fake-child>', 'exec'), local)
        try: local['exercise']()('fake-graceful-timeout', ['authored-never-executed'], 180)
        except RuntimeError: pass
        else: raise AssertionError('Graceful exit0 after timeout was accepted')
        assert sent == [signal.SIGTERM]
        record('deadline-termination-fails-even-if-child-exits0')
    assert WRAPPER.read_bytes()==body
    return {'schema':'walkthu-generic-apk-wrapper-fix-controls/v1', 'wrapper_sha256':hashlib.sha256(body).hexdigest(),
            'controls':controls, 'count':len(controls), 'wall_s':time.monotonic()-started,
            'wrapper_main_executed':False, 'build_sdk_guest_executed':False,
            'actual_native_checkout_modified':False, 'source_unchanged_during_controls':True}


if __name__=='__main__': print(json.dumps(run(), indent=2))
