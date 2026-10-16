"""MIT. Freeze commands/cache identities for a fresh continuity artifact; no compiler."""
from pathlib import Path
import argparse
import hashlib
import json
import tarfile
import shlex
from original_closure import admit
HERE=Path(__file__).resolve().parent
ROOT=HERE.parent.parent
MONO=Path('/workspace/scratch/basalt-geometric-residual-observer-external/mono-quality-backend-v1')
OLD=Path('/workspace/scratch/basalt-geometric-residual-observer-external/backend-v1')
SEALED=Path('/tmp/walkthu-basalt-original-native-raster-480-external/run-2b837f74-72bd-4c91-b989-f3a844b4e9b7')
def sha(path):
    h=hashlib.sha256()
    with Path(path).open('rb') as f:
        for block in iter(lambda:f.read(65536),b''):h.update(block)
    return h.hexdigest()
def pin(path):
    p=Path(path).resolve()
    return {'path':str(p),'bytes':p.stat().st_size,'sha256':sha(p)}
def main():
    cli=argparse.ArgumentParser();cli.add_argument('--prepared',required=True,type=Path);cli.add_argument('--reuse-receipt',type=Path);cli.add_argument('--reuse-receipt-sha256');cli.add_argument('--reuse-bridges-receipt',type=Path);cli.add_argument('--reuse-bridges-receipt-sha256');cli.add_argument('--reuse-tracking-receipt',type=Path);cli.add_argument('--reuse-tracking-receipt-sha256');cli.add_argument('--output',required=True,type=Path);args=cli.parse_args()
    port=args.prepared.resolve()
    # These immutable successful declarations are not rerun or overwritten.
    receipt_path=MONO/'receipt.json'
    if sha(receipt_path)!='b97d00f54efa6a0c114c9dfb4223fa1dbf30d286f55fa626ee34ab46779d9c23':raise ValueError('actual-mono-receipt')
    actual=json.loads(receipt_path.read_text());jobs={j['name']:j['command']for j in actual['exact_jobs']}
    old_plan=ROOT/'basalt-geometric-residual-observer/backend-build-plan.json'
    legacy=json.loads(old_plan.read_text());old_jobs={j['name']:j['command']for j in legacy['jobs']}
    debug_path=HERE.parent/'debug-build-plan.json';debug=json.loads(debug_path.read_text())
    # All copied new helpers must be the current reviewed implementation.
    for name in ['core.h','continuity_collector.h','continuity_abi.h','snapshot.h']:
        if sha(port/name)!=sha(HERE/name):raise ValueError('prepared-owned-helper-stale')
    prepared_proof=json.loads((port/'source-proof.json').read_text())
    if not prepared_proof['whole_original_source_exact_after_removing_additions']:raise ValueError('original-numerical-source-proof')
    known={**debug['known_sha256'],**legacy['legacy_external_inputs_sha256'],**actual['reused_observed_objects']}
    for command in [jobs['wasm-link']]:
        for arg in command:
            if arg.endswith('.o')or arg.endswith('.a'):
                current=sha(arg)
                if arg in known and known[arg]!=current:raise ValueError('conflicting-cache-identity')
                known[arg]=current
    # Verify exact original cached dependency exclusions, not a source grep.
    exclusions=[]
    for row in legacy['original_unaffected_header_exclusion_proofs']:
        if row['target']!='wasm':continue
        p=Path('/workspace/scratch/basalt-vio-incremental-external')/f"wasm-dependency-{row['index']}.d"
        if sha(p)!=row['depfile_sha256']or 'sqrt_keypoint_vio.h' in p.read_text():raise ValueError('cached-derived-header-exclusion')
        known[str(p)]=row['depfile_sha256'];exclusions.append(pin(p))
    if len(exclusions)!=13:raise ValueError('exact-thirteen-prior-exclusions')
    # Mechanical dependency closure amendment: actual unit14 preflight exposed
    # this original cached header; verify it against the already acquired tag tar.
    magic=Path('/workspace/scratch/basalt-runtime-external/deps/magic_enum-extracted/magic_enum-0.9.7/include/magic_enum/magic_enum.hpp')
    archive=Path('/workspace/scratch/basalt-runtime-external/deps/magic_enum.tar.gz')
    magic_sha='38bef46843c8049b7dc5b3f25cc55b67b9e06ffefd1092be123bac76e6c41325'
    if sha(archive)!='b403d3dad4ef542fdc3024fa37d3a6cedb4ad33c72e31b6d9bab89dcaf69edf7' or sha(magic)!=magic_sha:raise ValueError('original-magic-enum-closure')
    with tarfile.open(archive,'r:gz') as handle:
        member=handle.getmember('magic_enum-0.9.7/include/magic_enum/magic_enum.hpp')
        if not member.isfile()or member.size!=62271 or hashlib.sha256(handle.extractfile(member).read()).hexdigest()!=magic_sha:raise ValueError('exact-cached-tag-member')
    known[str(magic)]=magic_sha;known[str(archive)]=sha(archive)
    original_headers,original_header_proof=admit()
    for path,digest in original_headers.items():
        if path in known and known[path]!=digest:raise ValueError('original-closure-conflict')
        known[path]=digest
    commands=[]
    # Original module byte identity guard, including original reactor.wasm basename.
    baseline=[v if v!=str(MONO/'build/reactor.wasm')else'@BUILD@/baseline/reactor.wasm'for v in jobs['wasm-link']]
    commands.append({'name':'baseline-exact-link','command':baseline,'cap_s':45})
    def compile_job(name,original,source,output,cap,definitions=()):
        cmd=list(original)
        cmd=[v for v in cmd if not v.startswith('-DWALKTHU_GEOMETRIC_')]
        cmd[1:1]=['-I'+str(port/'include'),'-I'+str(port),*definitions]
        cmd[cmd.index('-c')+1]=str(port/source);cmd[cmd.index('-o')+1]='@BUILD@/'+output+'.o'
        cmd[cmd.index('-MF')+1]='@BUILD@/'+output+'.d'
        commands.append({'name':name,'command':cmd,'cap_s':cap,'depfile':output+'.d'})
    compile_job('estimator',old_jobs['wasm-estimator'],'sqrt_keypoint_vio.cpp','wasm-estimator',540)
    compile_job('support-bridge',old_jobs['wasm-bridge'],'bridge.cpp','wasm-bridge',45)
    compile_job('residual-bridge',old_jobs['wasm-residual-bridge'],'residual_bridge.cpp','wasm-residual-bridge',45)
    profiles={}
    for label,folder in [('tracking240','tracking240-nominal'),('exploratory480','exploratory480-nominal')]:
        calibration=SEALED/folder/'provided-calibration.json';config=SEALED/folder/'provided-config.json'
        # Producer spelling comes from the prior sealed profile declaration.
        profile=json.loads((SEALED/folder/'summary.json').read_text())
        profiles[label]={'calibration':pin(calibration),'config':pin(config),'original_summary':pin(SEALED/folder/'summary.json')}
        # NEW explicit identity for the exact SEALED source transform, not an
        # allegedly preexisting ABI-header field. Pin the producer/profile code.
        raster=profile['profile']; dimension=240 if label=='tracking240' else 480
        if raster!={'width':dimension,'height':dimension,'kind':'native-floor-nearest-center-full512square-div256','nativeOutputProfile':('tracking-320x240' if dimension==240 else 'experimental-640x480-cap-not-app-profile')}:
            raise ValueError('exact-sealed-raster-declaration')
        profiles[label]['processing_identity']=f'tumvi-{raster["kind"]}-{dimension}x{dimension}-gray8-reexpand256-v1'
        definitions=[f'-DWALKTHU_GEOMETRIC_CALIBRATION_SHA256="{sha(calibration)}"',f'-DWALKTHU_GEOMETRIC_CONFIG_SHA256="{sha(config)}"',f'-DWALKTHU_GEOMETRIC_IMAGE_PROCESSING_IDENTITY="{profiles[label]["processing_identity"]}"']
        compile_job(label+'-reactor',jobs['wasm-reactor'],'reactor.cpp',label+'-reactor',300,definitions)
        cmd=list(jobs['wasm-link'])
        mapping={str(OLD/'build/wasm-estimator.o'):'@BUILD@/wasm-estimator.o',str(OLD/'build/wasm-bridge.o'):'@BUILD@/wasm-bridge.o',str(OLD/'build/wasm-residual-bridge.o'):'@BUILD@/wasm-residual-bridge.o',str(MONO/'build/wasm-reactor.o'):'@BUILD@/'+label+'-reactor.o',str(MONO/'build/reactor.wasm'):'@BUILD@/'+label+'/reactor.wasm'}
        commands.append({'name':label+'-link','command':[mapping.get(v,v)for v in cmd],'cap_s':45})
    # Unit14 is VioConfig; verify its actual transitive closure before reusing it.
    pp=list(old_jobs['wasm-estimator']);source=Path('/workspace/scratch/basalt-runtime-external/source/src/utils/vio_config.cpp')
    pp=pp[:pp.index('-c')]+['-MM','-MF','@BUILD@/unit14.d',str(source)]
    commands.insert(0,{'name':'unaffected-config-header-preflight','command':pp,'cap_s':45,'excluded_header_depfile':'unit14.d'})
    reuse=None
    if args.reuse_receipt is not None:
        if sha(args.reuse_receipt)!=args.reuse_receipt_sha256:raise ValueError('caller-completed-object-receipt')
        prior=json.loads(args.reuse_receipt.read_text());stage=prior['steps']['estimator'];prior_folder=args.reuse_receipt.resolve().parent
        estimator_job=next(j for j in commands if j['name']=='estimator')
        expected=[v.replace('@BUILD@',str(prior_folder))for v in estimator_job['command']]
        if prior['status']!='failed' or prior.get('failure_reason')!='undeclared-compile-dependency' or not prior['source_unchanged'] or prior['remaining_owned'] or stage['status']!='passed' or stage['exit_code']!=0 or stage.get('timed_out') or stage['remaining_owned'] or not stage['group_absent'] or stage['command']!=expected:raise ValueError('exact-completed-object-provenance')
        dep=prior_folder/'wasm-estimator.d';object_file=prior_folder/'wasm-estimator.o'
        paths=[Path(v).resolve()for v in shlex.split(dep.read_text().replace('\\\n',' ').split(':',1)[1])]
        current={**known,**{str(p.resolve()):sha(p)for p in port.rglob('*')if p.is_file()}}
        evidence={str(p):sha(p)for p in paths}
        if any(current.get(path)!=digest for path,digest in evidence.items()):raise ValueError('full-reused-estimator-dependency-closure')
        reuse={'receipt':pin(args.reuse_receipt),'depfile':pin(dep),'object':pin(object_file),'original_compiler_command':expected,'dependency_sha256':evidence,'old_before_manifest_missing_original_headers':86,'retrospective_admission':'original Git objects/tag archives plus successful whole SDK verification; no claim those86 were in old before-manifest'}
        commands.remove(estimator_job)
    reuse_bridges=[]
    if args.reuse_bridges_receipt is not None:
        if reuse is None or sha(args.reuse_bridges_receipt)!=args.reuse_bridges_receipt_sha256:raise ValueError('caller-completed-bridge-receipt')
        prior=json.loads(args.reuse_bridges_receipt.read_text());prior_folder=args.reuse_bridges_receipt.resolve().parent
        if prior['status']!='failed'or prior['failure_reason']!='step-failed'or not prior['source_unchanged']or prior['remaining_owned']or not prior['steps']['tracking240-reactor'].get('timed_out'):raise ValueError('retained-wrapper-timeout-required')
        for stage_name,basename in [('support-bridge','wasm-bridge'),('residual-bridge','wasm-residual-bridge')]:
            stage=prior['steps'][stage_name];job=next(j for j in commands if j['name']==stage_name);expected=[v.replace('@BUILD@',str(prior_folder))for v in job['command']]
            if stage['status']!='passed'or stage['exit_code']!=0 or stage.get('timed_out')or stage['remaining_owned']or not stage['group_absent']or stage['command']!=expected:raise ValueError('exact-completed-bridge-provenance')
            dep=prior_folder/(basename+'.d');paths=[Path(v).resolve()for v in shlex.split(dep.read_text().replace('\\\n',' ').split(':',1)[1])]
            current={**known,**{str(p.resolve()):sha(p)for p in port.rglob('*')if p.is_file()}};evidence={str(p):sha(p)for p in paths}
            if any(current.get(path)!=digest for path,digest in evidence.items()):raise ValueError('full-reused-bridge-input-closure')
            reuse_bridges.append({'stage':stage_name,'basename':basename,'receipt':pin(args.reuse_bridges_receipt),'depfile':pin(dep),'object':pin(prior_folder/(basename+'.o')),'original_compiler_command':expected,'dependency_sha256':evidence});commands.remove(job)
    reuse_wrappers=[]
    if args.reuse_tracking_receipt is not None:
        if not reuse_bridges or sha(args.reuse_tracking_receipt)!=args.reuse_tracking_receipt_sha256:raise ValueError('caller-completed-tracking-receipt')
        prior=json.loads(args.reuse_tracking_receipt.read_text());prior_folder=args.reuse_tracking_receipt.resolve().parent;stage=prior['steps']['tracking240-reactor'];linked=prior['steps']['tracking240-link']
        job=next(j for j in commands if j['name']=='tracking240-reactor');expected=[v.replace('@BUILD@',str(prior_folder))for v in job['command']]
        if prior['status']!='failed'or prior['failure_reason']!='step-failed'or not prior['source_unchanged']or prior['remaining_owned']or not prior['steps']['exploratory480-reactor'].get('timed_out')or stage['status']!='passed'or stage['exit_code']!=0 or stage.get('timed_out')or stage['remaining_owned']or not stage['group_absent']or stage['command']!=expected or linked['status']!='passed'or linked['exit_code']!=0:raise ValueError('complete-tracking-only-remaining480-timeout')
        dep=prior_folder/'tracking240-reactor.d';paths=[Path(v).resolve()for v in shlex.split(dep.read_text().replace('\\\n',' ').split(':',1)[1])]
        current={**known,**{str(p.resolve()):sha(p)for p in port.rglob('*')if p.is_file()}};evidence={str(p):sha(p)for p in paths}
        if any(current.get(path)!=digest for path,digest in evidence.items()):raise ValueError('full-reused-tracking-input-closure')
        reuse_wrappers.append({'stage':'tracking240-reactor','basename':'tracking240-reactor','receipt':pin(args.reuse_tracking_receipt),'depfile':pin(dep),'object':pin(prior_folder/'tracking240-reactor.o'),'module':pin(prior_folder/'tracking240/reactor.wasm'),'original_compiler_command':expected,'dependency_sha256':evidence});commands.remove(job)
    if reuse is not None:
        # Entire remaining transitive closures are checked BEFORE any compile.
        preflights=[]
        for job in commands:
            if '-c'not in job['command']:continue
            cmd=list(job['command']);cmd[cmd.index('-c')]='-M';index=cmd.index('-o');del cmd[index:index+2]
            if '-MD'in cmd:cmd.remove('-MD')
            depname=job['name']+'-preflight.d';cmd[cmd.index('-MF')+1]='@BUILD@/'+depname
            preflights.append({'name':job['name']+'-preflight','command':cmd,'cap_s':30,'depfile':depname})
        commands=preflights+commands
    sources=[pin(p)for p in sorted(HERE.iterdir())if p.is_file()]+[pin(p)for p in sorted(port.rglob('*'))if p.is_file()]
    sources.extend([pin(receipt_path),pin(old_plan),pin(debug_path),pin(HERE.parent/'run_trace.py'),pin(source),pin(ROOT/'basalt-original-native-raster-480/producer.py'),pin(ROOT/'basalt-original-native-raster-480/profiles.mjs')])
    for profile in profiles.values():sources.extend([profile['calibration'],profile['config'],profile['original_summary']])
    if reuse is not None:sources.extend([reuse['receipt'],reuse['depfile'],reuse['object']])
    for reused in reuse_bridges+reuse_wrappers:
        sources.extend([reused['receipt'],reused['depfile'],reused['object']])
        if 'module'in reused:sources.append(reused['module'])
    sources.extend(debug['sources']);sources.append(pin(ROOT/'basalt-runtime/source-pins.json'))
    tool_realpaths={str(cmd[0]):str(Path(cmd[0]).resolve())for cmd in [debug['sdk_command'],[debug['node']['path']],*[j['command']for j in commands]]}
    sources.extend(pin(p)for p in tool_realpaths.values())
    plan={'schema':'basalt-trial-continuity-build-plan-v1','tool_realpaths':tool_realpaths,'status':'frozen-before-artifact-output','whole_cap_s':900,'execution_cap_s':840,'resource_guard':{'conservative_anon_shmem_kernel_limit_bytes':15*1024**3,'disk_reserve_bytes':512*1024**2,'sample_period_s':.5,'oom_counter_delta_allowed':0,'enforcement':'terminate-only-owned-stage-group; monitored-threshold-not-OS-quota'},'new_numeric_equations':False,'GT_read':False,'prepared':str(port),'known_sha256':known,'sources':sources,'commands':commands,'profiles':profiles,'baseline_module':actual['artifacts']['reactor.wasm'],'node':debug['node'],'host':debug['host'],'sdk_command':debug['sdk_command'],'sdk_verify_cap_s':180,'cached_exclusions':exclusions,'original_header_closure':original_header_proof,'unaffected_WASM_objects':14,'heavy_estimator_compiles':0 if reuse else 1,'reuse_estimator':reuse,'reuse_bridges':reuse_bridges,'reuse_wrappers':reuse_wrappers,'all_collector_class_definitions_recompiled':True,'replay_separate_budget_s':600,'replay_fixed_rows':1202}
    args.output.write_text(json.dumps(plan,indent=2)+'\n');print(sha(args.output))
if __name__=='__main__':main()
