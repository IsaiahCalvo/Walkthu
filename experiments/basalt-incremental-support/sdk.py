"""Execute original SDK archive/file verifier only inside owned build budget."""
import hashlib,importlib.util,json,sys
from pathlib import Path
HERE=Path(__file__).resolve().parent
BASE=HERE.parent/'basalt-vio-wasm'
if __name__=='__main__':
    plan=json.loads((HERE/'results/build-plan.json').read_text())
    # Method freeze covers these actual imported helper bytes and their dependencies.
    sys.path.insert(0,str(BASE));sys.modules.pop('prepare',None)
    spec=importlib.util.spec_from_file_location('original_SDK_verifier',BASE/'build.py')
    source=importlib.util.module_from_spec(spec);spec.loader.exec_module(source)
    compiler=Path(next(job['command'][0]for job in plan['jobs']if job['name']=='wasm-estimator'))
    tool=source.verify_sdk(compiler.parent.parent)
    if tool!=plan['expected_SDK_tool']:raise ValueError('SDK/compiler closure differs from completed kernel')
    print(json.dumps({'matched_completed_kernel_tool':True,'tool':tool}))
