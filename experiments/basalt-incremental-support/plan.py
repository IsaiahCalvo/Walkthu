"""Source-only exact compile/link plan and original cached-object closure."""
import argparse,hashlib,json,shlex
from pathlib import Path
from prepare import HERE,KERNEL,CPP_SHA,HEADER_SHA,REACTOR_SHA,COMPONENT_SHA

EXTERNAL=Path('/workspace/scratch/basalt-incremental-support-external')
KERNEL_BUILD=Path('/workspace/scratch/basalt-vio-incremental-external/build-stage2.json')
KERNEL_SHA='6110f5b0dca17285d9d6ba6341cbb7d6148a72d73385172380958f054dbdce42'
REACTOR_BUILD=Path('/workspace/scratch/basalt-vio-reactor-external/build.json')
REACTOR_SHA='9fe3296d8437c36112f897171f0bb768c8117e83facba4d20ad27f005de045f0'
BASELINE=Path('/workspace/scratch/basalt-vio-wasm-external/execution-stage2.json')
BASELINE_SHA='6420707de8a5a7bcf85ed9bc7f58d0acf3ef3bee9bcd10a7b87f0eb105883de8'
sha=lambda path:hashlib.sha256(Path(path).read_bytes()).hexdigest()


def trim(command):
    if command.count('-c')!=1 or command.count('-o')!=1:raise ValueError('Expected one actual compile input/output')
    result=[];index=0
    while index<len(command):
        if command[index]in {'-c','-o'}:index+=2
        else:result.append(command[index]);index+=1
    return result


def make_plan():
    for path,digest in [(KERNEL_BUILD,KERNEL_SHA),(REACTOR_BUILD,REACTOR_SHA),(BASELINE,BASELINE_SHA)]:
        if sha(path)!=digest:raise ValueError('Completed frozen source receipt changed')
    kernel=json.loads(KERNEL_BUILD.read_text());reactor=json.loads(REACTOR_BUILD.read_text())
    if not kernel.get('completed')or not kernel.get('source_unchanged')or not reactor.get('completed')or not reactor.get('source_unchanged'):raise ValueError('Completed immutable kernel/reactor required')
    inputs={str(KERNEL_BUILD):KERNEL_SHA,str(REACTOR_BUILD):REACTOR_SHA,str(BASELINE):BASELINE_SHA}
    def pin(path,digest):
        if str(path)in inputs and inputs[str(path)]!=digest:raise ValueError('Conflicting authoritative input hash')
        inputs[str(path)]=digest
    for group in ['reused_source_freeze','external_input_freeze']:
        for path,digest in kernel[group].items():pin(path,digest)
    for info in kernel['compiled_objects'].values():pin(info['path'],info['sha256'])
    for path,digest in inputs.items():
        if sha(path)!=digest:raise ValueError('Original cached closure changed: '+path)
    preparation=json.loads((HERE/'results/preparation.json').read_text())
    for path,digest in preparation['prepared_files_sha256'].items():
        if sha(path)!=digest:raise ValueError('New prepared source changed')
        pin(path,digest)
    if sha(KERNEL/'include/basalt/vi_estimator/sqrt_keypoint_vio.h')!=HEADER_SHA:raise ValueError('Derived header/layout changed')
    pin(KERNEL/'include/basalt/vi_estimator/sqrt_keypoint_vio.h',HEADER_SHA)
    pin(HERE/'results/preparation.json',sha(HERE/'results/preparation.json'))
    # Existing actual preprocessor evidence proves all 13+13 original math TUs
    # did not include the changed derived header in the prior incremental port.
    dependency_proofs=[]
    for entry in kernel['unaffected_dependency_evidence']:
        dep=KERNEL.parent/(entry['target']+'-dependency-'+str(entry['index'])+'.d')
        if sha(dep)!=entry['depfile_sha256']:raise ValueError('Original cached dependency proof changed')
        paths=shlex.split(dep.read_text().replace('\\\n',' ').split(':',1)[1])
        if any(Path(path).name=='sqrt_keypoint_vio.h'for path in paths):raise ValueError('Cached unit uses modified derived layout')
        pin(dep,sha(dep));dependency_proofs.append({'index':entry['index'],'target':entry['target'],'depfile_sha256':sha(dep),'derived_header_in_dependencies':False})
    if len(dependency_proofs)!=26:raise ValueError('Cached math source denominator changed')
    port=EXTERNAL/'port';build=EXTERNAL/'build'
    native_original=next(job['command']for job in kernel['native_completed_steps']if job['stage']=='native-estimator')
    native=[*trim(native_original),'-I'+str(port),'-I'+str(HERE)]
    wasm=[*trim(kernel['successful_jobs']['wasm-estimator']['command']),'-I'+str(port),'-I'+str(HERE)]
    old_native_link=next(job['command']for job in kernel['native_completed_steps']if job['stage']=='native-driver-link')
    old_wasm_link=kernel['successful_jobs']['wasm-driver-link']['command']
    native_estimator=kernel['compiled_objects']['native-estimator.o']['path']
    native_driver=kernel['compiled_objects']['native-driver.o']['path']
    wasm_estimator=kernel['compiled_objects']['wasm-estimator.o']['path']
    wasm_driver=kernel['compiled_objects']['wasm-driver.o']['path']
    def link(original,old_estimator,old_driver,target):
        if original.count(old_estimator)!=1 or original.count(old_driver)!=1:raise ValueError('Exact original math/driver link slots required')
        result=[str(build/(target+'-estimator.o'))if item==old_estimator else str(build/(target+'-reactor.o'))if item==old_driver else item for item in original]
        result[result.index('-o')+1]=str(build/('support-native'if target=='native'else'reactor.wasm'))
        result.extend([str(build/(target+'-bridge.o'))])
        if target=='native':result.append(str(build/'native-harness.o'))
        else:result.extend(['-mexec-model=reactor',*['-Wl,--export='+name for name in ['walkthu_alloc','walkthu_free','walkthu_call','walkthu_result_ptr','walkthu_result_len']]])
        return result
    jobs=[]
    def job(name,command,cap):
        value={'name':name,'command':list(map(str,command)),'cap_s':cap}
        if '-c'in value['command']:
            offset=value['command'].index('-c');value['translation_unit']=value['command'][offset+1]
            value['preprocess_command']=[*trim(value['command']),'-M','-MF',str(build/(name+'.d')),'-MT','observer',value['translation_unit']]
        elif name=='native-encoding-controls':
            value['translation_unit']=str(HERE/'controls.cpp')
            value['preprocess_command']=[*native,'-pthread','-M','-MF',str(build/(name+'.d')),'-MT','observer',value['translation_unit']]
        jobs.append(value)
    job('native-encoding-controls',[*native,HERE/'controls.cpp','-pthread','-o',build/'encoding-controls'],120)
    job('native-encoding-controls-execute',[build/'encoding-controls'],20)
    for target,flags in [('native',native),('wasm',wasm)]:
        for unit,source in [('estimator',port/'sqrt_keypoint_vio.cpp'),('bridge',port/'bridge.cpp'),('reactor',port/'reactor.cpp')]:
            extra=['-DWALKTHU_NATIVE_HARNESS']if target=='native'and unit=='reactor'else[]
            job(target+'-'+unit,[*flags,*extra,'-c',source,'-o',build/(target+'-'+unit+'.o')],450 if unit=='estimator'else 120)
        if target=='native':job('native-harness',[*native,'-c',HERE/'native.cpp','-o',build/'native-harness.o'],60)
        job(target+'-link',link(old_native_link if target=='native'else old_wasm_link,
             native_estimator if target=='native'else wasm_estimator,native_driver if target=='native'else wasm_driver,target),90)
    cached={}
    # Native-unaffected.a contains the 13 original byte-verified source members.
    native_archive=kernel['compiled_objects']['native-unaffected.a']
    cached[native_archive['path']]=native_archive['sha256']
    for index,entry in kernel['wasm_unaffected_objects'].items():
        obj=Path('/workspace/scratch/basalt-vio-wasm-external')/('unit-'+index+'.o')
        if sha(obj)!=entry['sha256']:raise ValueError('Original WASM math object changed')
        cached[str(obj)]=entry['sha256'];pin(obj,entry['sha256'])
    if len(cached)!=15:raise ValueError('Expected 13 native members plus14WASM/fmt cached objects')
    baseline=json.loads(BASELINE.read_text())
    fixed_inputs={name:{'events_sha256':baseline['cases'][name]['input_sha256'],'expected_queries':61 if name=='stereo-prefix'else 121}for name in ['stereo','mono','empty','stereo-prefix','stereo-future']}
    return {'kind':'source-only exact planned commands, not compilation or input-row access',
      'protocol_sha256':sha(HERE/'protocol.md'),'compiler_or_numerical_code_executed':False,
      'equation_reconstruction_exact':preparation['incremental_cpp_reconstructed_exact'],
      'derived_header_sha256_unchanged':HEADER_SHA,'external_inputs_sha256':inputs,
      'native_original_archive_member_sha256':kernel['native_unaffected_objects'],
      'cached_link_objects_sha256':cached,'unaffected_dependency_proofs':dependency_proofs,
      'jobs':jobs,'expected_SDK_tool':kernel['tool'],'compile_cumulative_budget_s':900,'jobs_parallelism':1,'fixed_original_inputs':fixed_inputs,
      'additional_fixed_health_controls':['mono-empty','mono-recycled'],'queries_per_runtime':787,
      'native_runtime_budget_s':120,'Node_runtime_budget_s':180,'Chromium_runtime_budget_s':180,
      'native_qualified_positions':0}


if __name__=='__main__':
    result=make_plan();(HERE/'results/build-plan.json').write_text(json.dumps(result,indent=2)+'\n')
    print(json.dumps({'source_plan_ready':True,'planned_jobs':len(result['jobs']),'cached_link_objects':len(result['cached_link_objects_sha256']),'dependency_proofs':len(result['unaffected_dependency_proofs'])}))
