"""MIT. Fresh mono-context reactors; existing observed numerical objects read-only."""
import time
START=time.monotonic()
import argparse
import hashlib
import json
import os
from pathlib import Path
import re
import sys
import uuid
HERE=Path(__file__).resolve().parent
OBSERVER=HERE.parents[1]
sys.path.insert(0,str(OBSERVER/'negative-replay'))
sys.path.insert(0,str(OBSERVER))
from owned_runner import Runner
from build_backend import dependencies
# Explicit local source module; avoid the parent module with the same filename.
import importlib.util
_spec=importlib.util.spec_from_file_location('mono_prepare',HERE/'prepare.py')
_preparation=importlib.util.module_from_spec(_spec);_spec.loader.exec_module(_preparation)
BASE=Path('/workspace/scratch/basalt-geometric-residual-observer-external')
OLD=BASE/'backend-v1'
COMPLETED=BASE/'backend-continuation-v1/receipt.json'
RUNTIME=Path('/workspace/scratch/indoor-basalt-incremental-support/experiments/basalt-incremental-support/runtime-freeze.json')
OUTPUT=BASE/'mono-quality-backend-v1'

def sha(path):
    h=hashlib.sha256()
    with Path(path).open('rb') as f:
        for block in iter(lambda:f.read(1024*1024),b''):h.update(block)
    return h.hexdigest()

def checked(path,digest):
    if sha(path)!=digest:raise ValueError('frozen-input-changed: '+str(path))

def jobs(oldplan,output,context):
    result=[]
    for name in ('native-reactor','native-link','wasm-reactor','wasm-link'):
        old=next(job for job in oldplan['jobs'] if job['name']==name)
        command=[]
        for value in old['command']:
            if value==str(OLD/'port/reactor.cpp'):value=str(output/'port/reactor.cpp')
            elif value==str(OLD/'build'/('native-reactor.o' if name.startswith('native') else 'wasm-reactor.o')):
                value=str(output/'build'/Path(value).name)
            elif value==str(OLD/'build'/('support-native' if name=='native-link' else 'reactor.wasm')):
                value=str(output/'build'/Path(value).name)
            elif value==str(OLD/'build'/('native-reactor.d' if name=='native-reactor' else 'wasm-reactor.d')):
                value=str(output/'build'/Path(value).name)
            elif value.startswith('-DWALKTHU_GEOMETRIC_CALIBRATION_SHA256='):value='-DWALKTHU_GEOMETRIC_CALIBRATION_SHA256='+json.dumps(context['calibration']['sha256'])
            elif value.startswith('-DWALKTHU_GEOMETRIC_CONFIG_SHA256='):value='-DWALKTHU_GEOMETRIC_CONFIG_SHA256='+json.dumps(context['config']['sha256'])
            elif value.startswith('-DWALKTHU_GEOMETRIC_IMAGE_PROCESSING_IDENTITY='):value='-DWALKTHU_GEOMETRIC_IMAGE_PROCESSING_IDENTITY='+json.dumps(context['image_processing_identity'])
            command.append(value)
        result.append({'name':name,'command':command,'inclusive_cap_s':240 if name.endswith('-reactor') else 30})
    return result

def main():
    parser=argparse.ArgumentParser(description=__doc__);parser.add_argument('--cpu',required=True,type=int)
    args=parser.parse_args();os.sched_setaffinity(0,{args.cpu})
    if OUTPUT.exists() or any(p.is_symlink() or (p/'.git').exists() for p in (OUTPUT,*OUTPUT.parents)):
        raise ValueError('fresh dedicated external build required')
    OUTPUT.mkdir()
    result={'schema':'walkthu-geometric-residual-backend-build-actual-v1','status':'pending','attempt':uuid.uuid4().hex,
        'commands':[],'budget_s':600,'cpu_affinity':[args.cpu],'shared_host_contention':True,
        'compiled_artifacts_complete':False,'numerical_or_sensor_or_reference_execution':False,
        'native_qualified_positions':0,'same_world_recovery_qualification':None}
    runner=Runner(OUTPUT,START,600,result);runner.save()
    try:
        source={str(p):sha(p) for p in HERE.iterdir() if p.is_file() and p.suffix in {'.py','.json','.md'}}
        plan=json.loads((HERE/'plan.json').read_bytes())
        checked(COMPLETED,plan['completed_observer_receipt_sha256'])
        checked(RUNTIME,plan['original_runtime_freeze_sha256'])
        for p,digest in plan['source_metadata_pins'].items():checked(p,digest)
        prior=json.loads(COMPLETED.read_bytes())
        if prior['status']!='passed' or not prior['compiled_artifacts_complete']:raise ValueError('actual observed objects unavailable')
        oldplan=json.loads((OLD/'build-plan.json').read_bytes())
        context=plan['runtime_context'];result['runtime_context']=context
        guarded={}
        def merge(values):
            for p,digest in values.items():
                if p in guarded and guarded[p]!=digest:raise ValueError('conflicting input pins')
                guarded[p]=digest
        merge(json.loads((OLD/'legacy-current-inputs.json').read_bytes()))
        merge(json.loads((OLD/'precompile-header-pins.json').read_bytes()))
        merge(prior['actual_cached_artifacts_sha256']);merge(source)
        runtime=json.loads(RUNTIME.read_bytes())
        merge({p:runtime['files_sha256'][p] for p in runtime['observed_native_dynamic_libraries']})
        for p,digest in plan['source_metadata_pins'].items():merge({p:digest})
        for field in ('calibration','config'):merge({context[field]['path']:context[field]['sha256']})
        native=oldplan['native_compiler_expected_sha256'];compiler=next(j['command'][0] for j in oldplan['jobs'] if j['name']=='wasm-reactor')
        merge({'/usr/bin/c++':native,compiler:oldplan['SDK_expected']['compiler_sha256']})
        for p,digest in guarded.items():checked(p,digest)
        runner.run([sys.executable,'-B',OBSERVER/'sdk_check.py',Path(compiler).parent.parent,OLD/'build-plan.json'],'existing-SDK-byte-verification',90)
        preparation=_preparation.prepare(OUTPUT/'port');result['preparation']=preparation
        (OUTPUT/'build').mkdir()
        commands=jobs(oldplan,OUTPUT,context);result['exact_jobs']=commands
        result['reused_observed_objects']={p:d for p,d in prior['actual_cached_artifacts_sha256'].items() if p.endswith('.o') and 'reactor.o' not in p}
        result['reactor_only_rebuild']=True;result['source_sha256']=source
        pre_sets={};fresh_headers={}
        for job in commands:
            if '-c' not in job['command']:continue
            command=list(job['command']);target=command[command.index('-o')+1]
            for flag in ('-o','-MF'):
                i=command.index(flag);del command[i:i+2]
            command.remove('-c');command.remove('-MD')
            dep=OUTPUT/'build'/(job['name']+'.pre.d')
            command+=['-M','-MF',str(dep),'-MT',target]
            runner.run(command,'preprocess-'+job['name'],45)
            pre_sets[job['name']]=dependencies(dep)
            for p in pre_sets[job['name']]:fresh_headers[p]=sha(p)
        merge(fresh_headers)
        (OUTPUT/'actual-input-pins.json').write_text(json.dumps(guarded,indent=2)+'\n')
        result['actual_input_pins_sha256']=sha(OUTPUT/'actual-input-pins.json')
        result['actual_precompile_dependencies']={'translation_units':len(pre_sets),'files':len(fresh_headers)}
        for job in commands:
            for p,digest in guarded.items():checked(p,digest)
            runner.run(job['command'],job['name'],job['inclusive_cap_s'])
            if '-c' in job['command'] and dependencies(OUTPUT/'build'/(job['name']+'.d'))!=pre_sets[job['name']]:raise ValueError('compiled dependency closure changed')
        runner.run(['/usr/bin/ldd',OUTPUT/'build/support-native'],'actual-native-loader',15)
        loaded=set()
        for line in (OUTPUT/'actual-native-loader.log').read_text().splitlines():
            found=re.search(r'(?:=>\s*)?(/[^\s]+)\s+\(',line)
            if found:loaded.add(str(Path(found.group(1)).resolve()))
            elif 'not found' in line:raise ValueError('unresolved native library')
        if loaded!=set(runtime['observed_native_dynamic_libraries']):raise ValueError('actual native library closure differs')
        result['observed_native_dynamic_libraries']={p:sha(p) for p in sorted(loaded)}
        for p,digest in guarded.items():checked(p,digest)
        result['artifacts']={name:{'path':str(OUTPUT/'build'/name),'sha256':sha(OUTPUT/'build'/name),'bytes':(OUTPUT/'build'/name).stat().st_size} for name in ('support-native','reactor.wasm')}
        result.update(status='passed',compiled_artifacts_complete=True,source_unchanged=True,original_inputs_unchanged=True,
            actual_header_closure_unchanged=True,canonical_or_application_artifact_modified=False,runtime_or_parser_controls_passed=False)
    except BaseException as error:result.update(status='failed',error=type(error).__name__+': '+str(error),compiled_artifacts_complete=False)
    finally:
        result['no_child_running']=all(c.get('cleanup_complete') is True for c in result['commands'])
        result['within_budget']=time.monotonic()-START<=600
        if not result['no_child_running'] or not result['within_budget']:result.update(status='failed',compiled_artifacts_complete=False)
        runner.save();wall=time.monotonic()-START
        print(json.dumps({'status':result['status'],'post_primary_publication_wall_s_lower_bound':wall,'budget_s':600,
            'no_child_running':result['no_child_running'],'final_same_process_tail':'unmeasured'}))
    return 0 if result['status']=='passed' and time.monotonic()-START<=600 else 1

if __name__=='__main__':raise SystemExit(main())
