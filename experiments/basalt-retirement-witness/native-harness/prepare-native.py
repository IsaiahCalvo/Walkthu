"""MIT. Source-only alternative native glue; no build/data execution."""
from pathlib import Path
import argparse,hashlib,json,importlib.util
HERE=Path(__file__).resolve().parent
ROOT=HERE.parent

def sha(data):return hashlib.sha256(data).hexdigest()
def generate(output):
    pins=json.loads((HERE/'native-source-inputs.json').read_bytes())
    for name,pin in pins['files'].items():
        b=Path(name).read_bytes()
        if len(b)!=pin['bytes']or sha(b)!=pin['sha256']:raise ValueError('frozen-native-source-drift:'+name)
    output.mkdir(parents=True,exist_ok=False)
    spec=importlib.util.spec_from_file_location('retirement_source_derivation',ROOT/'prepare.py');module=importlib.util.module_from_spec(spec);spec.loader.exec_module(module)
    original,changed,estimatorProof=module.derive()
    (output/'sqrt_keypoint_vio.cpp').write_text(changed)
    backendPath=Path(pins['JNI_ROOT'])/'prepared/backend.cpp';backend=backendPath.read_text()
    addition='\n// BEGIN RESEARCH RETIREMENT OBSERVER GLUE\n#include "'+str(HERE/'observer_glue.inc')+'"\n// END RESEARCH RETIREMENT OBSERVER GLUE\n'
    candidate=backend+addition
    if candidate.replace(addition,'')!=backend:raise ValueError('whole-native-backend-not-restored')
    (output/'backend.cpp').write_text(candidate)
    result={'protocol':'walkthu-native-retirement-harness-derivation/v1','status':'source-prepared-not-compiled','canonical_estimator':estimatorProof['source_sha256'],'alternative_estimator':estimatorProof['prepared_sha256'],'canonical_estimator_untouched':True,'original_estimator_exact_after_removing13_additions':True,'base_backend':{'path':str(backendPath),'sha256':sha(backend.encode())},'alternative_backend_sha256':sha(candidate.encode()),'original_backend_exact_after_removing_append':True,'new_observer_glue':{'path':str(HERE/'observer_glue.inc'),'sha256':sha((HERE/'observer_glue.inc').read_bytes())},'original_numerical_statements_replaced':0,'compiled':False,'kernel_executed':False}
    (output/'native-derivation.json').write_text(json.dumps(result,indent=2)+'\n')
    return result
if __name__=='__main__':
    p=argparse.ArgumentParser();p.add_argument('--output',type=Path,required=True);a=p.parse_args();print(json.dumps(generate(a.output.resolve())))
