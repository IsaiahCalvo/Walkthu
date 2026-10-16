"""Authored environment controls only; never load Expo or any .env file."""
import ast
import hashlib
import json
from pathlib import Path
import runpy
import time


def run():
    start = time.monotonic()
    leaf = Path(__file__).resolve().parent.parent
    # Preserve, and rerun unchanged, the fifteen prior control definitions.
    previous = runpy.run_path(str(leaf/'fix_controls.py'))['run']()
    wrapper = leaf.parent/'generic-native-apk-build/run.py'
    body = wrapper.read_bytes()
    tree = ast.parse(body)
    nodes = [n for n in tree.body if isinstance(n, (ast.Import, ast.ImportFrom)) or
             (isinstance(n, ast.FunctionDef) and n.name=='safe_environment') or
             (isinstance(n, ast.Assign) and any(isinstance(t, ast.Name) and t.id=='SDK_OVERRIDES' for t in n.targets))]
    env = {}
    exec(compile(ast.Module(body=nodes, type_ignores=[]), '<wrapper-env-only>', 'exec'), env)
    checks = []
    for name, inherited, declared in [
        ('default-forced', {'PATH':'/authored/bin'}, {}),
        ('inherited0-cannot-enable-dotenv', {'PATH':'/authored/bin','EXPO_NO_DOTENV':'0'}, {}),
        ('declared0-cannot-enable-dotenv', {'PATH':'/authored/bin'}, {'EXPO_NO_DOTENV':'0'}),
        ('both0-cannot-enable-dotenv', {'PATH':'/authored/bin','EXPO_NO_DOTENV':'0'}, {'EXPO_NO_DOTENV':'0'}),
    ]:
        safe = env['safe_environment'](inherited, declared, '/pinned/bin/node', '--max-old-space-size=2048')
        assert safe['EXPO_NO_DOTENV']=='1'
        assert safe['PATH']=='/pinned/bin:/authored/bin' and safe['NODE_OPTIONS']=='--max-old-space-size=2048'
        checks.append({'name':name,'passed':True})
    assert wrapper.read_bytes()==body
    return {'schema':'walkthu-generic-apk-dotenv-controls/v1','wrapper_sha256':hashlib.sha256(body).hexdigest(),
            'prior_controls':previous,'additional_controls':checks,'total_controls':previous['count']+len(checks),
            'wall_s':time.monotonic()-start,'dotenv_values_read':False,'sdk_or_build_or_guest_executed':False,
            'wrapper_main_executed':False,'actual_native_checkout_modified':False}


if __name__=='__main__': print(json.dumps(run(),indent=2))
