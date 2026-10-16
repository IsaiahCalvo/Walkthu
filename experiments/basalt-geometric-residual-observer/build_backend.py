"""MIT. Fresh serial native/WASM diagnostic build; no candidate/data execution."""
import time
STARTED=time.monotonic()
import argparse
import hashlib
import json
import os
from pathlib import Path
import shlex
import sys
import uuid
from backend_plan import plan,DEFAULT_OUTPUT
from prepare import prepare
from process_runner import Runner
HERE=Path(__file__).resolve().parent


def sha(path):
    h=hashlib.sha256()
    with Path(path).open('rb') as stream:
        while True:
            block=stream.read(1024*1024)
            if not block:return h.hexdigest()
            h.update(block)


def snapshot():
    return {str(p):sha(p) for p in sorted(HERE.iterdir()) if p.is_file() and p.suffix in {'.py','.h','.inc','.cpp','.patch','.json','.md'}}


def dependencies(path):
    text=Path(path).read_text().replace('\\\n',' ')
    if ':' not in text:raise ValueError('Malformed actual dependency output')
    return {str(Path(p).absolute()) for p in shlex.split(text.split(':',1)[1])}


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--output',default=str(DEFAULT_OUTPUT));parser.add_argument('--cpu',type=int,choices=range(4),required=True)
    parser.add_argument('--calibration-file',type=Path,required=True);parser.add_argument('--config-file',type=Path,required=True)
    parser.add_argument('--image-processing-identity',required=True)
    args=parser.parse_args();os.sched_setaffinity(0,{args.cpu})
    output=Path(args.output).absolute()
    if output!=DEFAULT_OUTPUT or any(p.is_symlink() or (p/'.git').exists() for p in (output,*output.parents)):
        raise ValueError('Dedicated fresh external build path required')
    output.mkdir(parents=True,exist_ok=False)
    result={'schema':'walkthu-geometric-residual-backend-build-actual-v1','status':'pending','attempt':uuid.uuid4().hex,
        'compiled_artifacts_complete':False,'commands':[],'budget_s':900,'cpu_affinity':[args.cpu],
        'data_or_candidate_or_reference_execution':False,'native_qualified_positions':0,'same_world_recovery_qualification':None}
    runner=Runner(output,STARTED,900,result);runner.save()
    try:
        source=snapshot();declaration=plan(output)
        context={}
        for name,path in (('calibration',args.calibration_file),('config',args.config_file)):
            path=path.absolute()
            if not path.is_file() or path.is_symlink() or not 0<path.stat().st_size<=1024*1024:raise ValueError('Bounded regular runtime context file required')
            context[name]={'path':str(path),'sha256':sha(path),'bytes':path.stat().st_size}
        identity=args.image_processing_identity
        if not identity.isascii() or not 1<=len(identity)<=128 or any(ord(c)<32 for c in identity):raise ValueError('Bounded processing identity required')
        context['image_processing_identity']=identity
        defines=['-DWALKTHU_GEOMETRIC_CALIBRATION_SHA256='+json.dumps(context['calibration']['sha256']),
                 '-DWALKTHU_GEOMETRIC_CONFIG_SHA256='+json.dumps(context['config']['sha256']),
                 '-DWALKTHU_GEOMETRIC_IMAGE_PROCESSING_IDENTITY='+json.dumps(identity)]
        for job in declaration['jobs']:
            if job['name'].endswith('-reactor'):job['command'][1:1]=defines
        result['runtime_context']=context
        (output/'build-plan.json').write_text(json.dumps(declaration,indent=2)+'\n')
        result['source_sha256']=source;result['build_plan_sha256']=sha(output/'build-plan.json');runner.save()
        old=Path(declaration['legacy_actual_headers_receipt'])
        if sha(old)!=declaration['legacy_actual_headers_sha256']:raise ValueError('Original actual closure receipt differs')
        known=json.loads(old.read_bytes())['files_sha256']
        for path,digest in declaration['legacy_external_inputs_sha256'].items():
            if path in known and known[path]!=digest:raise ValueError('Conflicting original input declarations')
            known[path]=digest
        for path,digest in known.items():
            if sha(path)!=digest:raise ValueError('Original header/source/object/library changed: '+path)
        if sha('/usr/bin/c++')!=declaration['native_compiler_expected_sha256']:raise ValueError('Original native compiler changed')
        (output/'legacy-current-inputs.json').write_text(json.dumps(known,indent=2)+'\n')
        sdk=next(j['command'][0] for j in declaration['jobs'] if j['name']=='wasm-estimator')
        runner.run([sys.executable,'-B',HERE/'sdk_check.py',Path(sdk).parent.parent,output/'build-plan.json'],'original-SDK-comparison',90)
        prepared,_=prepare(output/'port')
        expected=json.loads((HERE/'results/preparation.json').read_bytes())
        if prepared!=expected:raise ValueError('Fresh derived source differs from prepared source checkpoint')
        build=output/'build';build.mkdir()
        # Actual preprocessor dependency closures precede every object compile.
        # This is current precompile evidence, not historical proof for old cache.
        pre_sets={};header_pins={}
        for job in declaration['jobs']:
            if '-c' not in job['command']:continue
            command=list(job['command']);target=command[command.index('-o')+1]
            for flag in ('-o','-MF'):
                pos=command.index(flag);del command[pos:pos+2]
            command.remove('-c');command.remove('-MD')
            path=build/(job['name']+'.pre.d')
            command.extend(['-M','-MF',str(path),'-MT',target])
            runner.run(command,'preprocess-'+job['name'],45)
            found=dependencies(path);pre_sets[job['name']]=found
            for name in found:
                digest=sha(name)
                if name in header_pins and header_pins[name]!=digest:raise ValueError('Header changed during preprocessing')
                header_pins[name]=digest
        result['actual_precompile_dependencies']={'files':len(header_pins),'translation_units':len(pre_sets)}
        (output/'precompile-header-pins.json').write_text(json.dumps(header_pins,indent=2)+'\n');runner.save()
        for job in declaration['jobs']:
            for name,digest in source.items():
                if sha(name)!=digest:raise ValueError('Observer source changed')
            for name,digest in header_pins.items():
                if sha(name)!=digest:raise ValueError('Actual precompile header changed')
            runner.run(job['command'],job['name'],job['inclusive_cap_s'])
            if '-c' in job['command']:
                actual=dependencies(build/(job['name']+'.d'))
                if actual!=pre_sets[job['name']]:raise ValueError('Actual compile dependency set differs from precompile closure')
        for name,digest in {**known,**header_pins}.items():
            if sha(name)!=digest:raise ValueError('Frozen source/header/object/library changed after build')
        for name,digest in source.items():
            if sha(name)!=digest:raise ValueError('Observer source changed after build')
        for name in ('calibration','config'):
            if sha(context[name]['path'])!=context[name]['sha256']:raise ValueError('Runtime context file changed during build')
        artifacts={}
        for name in ('support-native','reactor.wasm'):
            p=build/name
            if not p.is_file() or not 0<p.stat().st_size<64*1024*1024:raise ValueError('Fresh artifact missing/bound violation')
            artifacts[name]={'path':str(p),'sha256':sha(p),'bytes':p.stat().st_size}
        runner.run(['/usr/bin/ldd',build/'support-native'],'actual-native-loader-trace',10)
        # This trace is retained for independent library closure review. It is
        # explicitly not a successful numerical or parser-control execution.
        result.update(status='passed',compiled_artifacts_complete=True,artifacts=artifacts,
            original_inputs_unchanged=True,actual_header_closure_unchanged=True,source_unchanged=True,
            independent_actual_artifact_review_pending=True,runtime_or_parser_controls_passed=False)
    except BaseException as error:
        result.update(status='failed',error=type(error).__name__+': '+str(error),compiled_artifacts_complete=False)
    finally:
        result['no_child_running']=all(x.get('cleanup_complete') is True for x in result['commands'])
        result['within_budget']=time.monotonic()-STARTED<=900
        if not result['no_child_running'] or not result['within_budget']:result.update(status='failed',compiled_artifacts_complete=False)
        runner.save()
        observed=time.monotonic()-STARTED
        if observed>900:
            result.update(status='failed',compiled_artifacts_complete=False,within_budget=False);runner.save()
        print(json.dumps({'status':result['status'],'compiled_artifacts_complete':result['compiled_artifacts_complete'],
            'post_primary_publication_wall_s_lower_bound':time.monotonic()-STARTED,'budget_s':900,
            'final_same_process_tail':'unmeasured; external caller must retain return/elapsed','no_child_running':result['no_child_running']}))
    return 0 if result['status']=='passed' and time.monotonic()-STARTED<=900 else 1


if __name__=='__main__':raise SystemExit(main())
