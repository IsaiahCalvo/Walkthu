"""MIT. Fresh serial NDK source build. Called only by the guarded outer supervisor."""
from pathlib import Path
import hashlib,json,os,re,shlex,struct,subprocess,sys,time

HERE=Path(__file__).resolve().parent
START=time.monotonic()
plan_bytes=(HERE/'plan.json').read_bytes()
assert len(sys.argv)==3 and hashlib.sha256(plan_bytes).hexdigest()==sys.argv[1]
plan=json.loads(plan_bytes);OUT=Path(sys.argv[2]);OUT.mkdir(mode=0o700,exist_ok=False)
assert str(Path(sys.executable).resolve())==plan['python']
baseline_bytes=Path(plan['baseline_plan']['path']).read_bytes()
assert hashlib.sha256(baseline_bytes).hexdigest()==plan['baseline_plan']['sha256']
baseline=json.loads(baseline_bytes);admitted={}
for section in ['source','candidate_source_tool_platform_closure']:
 for path,value in baseline[section].items():
  if path in plan['inherit_exact_paths']or any(path.startswith(prefix)for prefix in plan['inherit_path_prefixes']):
   if path in admitted and admitted[path]!=value:raise ValueError('conflicting-original-map-entry')
   admitted[path]=value
admitted.update(plan['extra_admitted_inputs'])
r={'protocol':'walkthu-native-basalt-NDK-build-evidence/v1','status':'pending','steps':[],
   'estimator_executed':False,'Android_executed':False,'native_qualified':False}
def save():
    temporary=OUT/'build-evidence.tmp';temporary.write_text(json.dumps(r,indent=2)+'\n');temporary.replace(OUT/'build-evidence.json')
def sha(path):
    digest=hashlib.sha256()
    with Path(path).open('rb')as stream:
        for block in iter(lambda:stream.read(1024**2),b''):digest.update(block)
    return digest.hexdigest()
def pin(path):
    p=Path(path);return {'bytes':p.stat().st_size,'sha256':sha(p),'realpath':str(p.resolve())}
def command(name,argv,cap,cwd=None):
    row={'name':name,'argv':argv,'cap_s':cap,'status':'started'};r['steps'].append(row);save();at=time.monotonic()
    try:
        with(OUT/(name+'.log')).open('xb')as stream:
            result=subprocess.run(argv,cwd=cwd or HERE,stdout=stream,stderr=subprocess.STDOUT,timeout=cap,check=False)
        row['exit_code']=result.returncode
        if result.returncode:raise ValueError('actual-step-nonzero:'+name)
        row['status']='passed'
    finally:
        row['wall_s']=time.monotonic()-at
        if row['status']=='started':row['status']='failed-or-incomplete'
        save()
def dependencies(path,cwd):
    body=Path(path).read_text().replace('\\\n',' ')
    if ':'not in body:raise ValueError('dependency-syntax')
    return sorted({str((Path(v)if Path(v).is_absolute()else Path(cwd)/v).resolve())for v in shlex.split(body.split(':',1)[1])})
def closure_guard(paths):
    generated=str((OUT/'jni').resolve())+'/'
    result={}
    for path in paths:
        actual=pin(path)
        if path.startswith(generated):
            if Path(path).name!='org_walkthu_nativebasalt_NativeBatchV2.h'or actual!=r['generated_JNI_header']:raise ValueError('unexpected-or-drifted-generated-header')
        elif path not in admitted or actual!=admitted[path]:raise ValueError('unadmitted-or-changed-header:'+path)
        result[path]=actual
    return result
def actual_link_inputs(expected_objects):
    # LLD --trace records archive(member) separately; hash the complete archive.
    result={}
    for line in(OUT/'serial-build.log').read_text().splitlines():
        value=line.strip()
        if value and not any(c.isspace()for c in value):
            path=Path(value.split('(',1)[0]);path=path if path.is_absolute()else OUT/'ndk'/path
            if path.is_file():
                key=str(path.resolve())
                if key not in admitted and not key.startswith(str((OUT/'ndk').resolve())+'/'):raise ValueError('unknown-link-trace-input:'+key)
                if key.startswith(str((OUT/'ndk').resolve())+'/')and key not in expected_objects:raise ValueError('unlisted-owned-link-object')
                result[key]=pin(path)
                if key in admitted and result[key]!=admitted[key]:raise ValueError('link-input-byte-drift')
    return result
try:
    (OUT/'jni').mkdir()
    replace=lambda argv:[v.replace('@BUILD@',str(OUT))for v in argv]
    command('javac-header',replace(plan['build_commands']['javac_header']),30)
    header=OUT/'jni/org_walkthu_nativebasalt_NativeBatchV2.h'
    names=re.findall(r'Java_org_walkthu_nativebasalt_NativeBatchV2_\w+',header.read_text())
    if len(names)!=5 or set(names)!=set(plan['JNI_exports']):raise ValueError('actual-javac-five-symbols')
    r['generated_JNI_header']=pin(header)
    command('configure',replace(plan['build_commands']['configure']),60)
    entries=json.loads((OUT/'ndk/compile_commands.json').read_bytes())
    sources=[str(Path(e['file']).resolve())for e in entries]
    if len(entries)!=22 or len(set(sources))!=22 or set(sources)!=set(plan['translation_units']):raise ValueError('exact22TUs-including14math')
    r['compile_commands']=entries;r['preflight_per_TU']={};union={}
    preflight_at=time.monotonic()
    for index,entry in enumerate(entries):
        if time.monotonic()-preflight_at>300:raise TimeoutError('aggregate-preflight300')
        args=entry.get('arguments')or shlex.split(entry['command'])
        if str(Path(args[0]).resolve())!=plan['NDK_clang_realpath']:raise ValueError('actual-NDK-clang-only')
        joined=' '.join(args)
        if '--target=aarch64-none-linux-android24'not in joined or '-ffast-math'in args or '-Ofast'in args:raise ValueError('target-or-math-flags')
        if '-O1'not in args or '-DBASALT_INSTANTIATIONS_DOUBLE'not in args or '-DEIGEN_DONT_PARALLELIZE'not in args:raise ValueError('original-required-numerical-flags')
        obj=Path(args[args.index('-o')+1]);obj=obj if obj.is_absolute()else Path(entry['directory'])/obj
        if obj.exists():raise ValueError('fresh-no-object-reuse-required')
        pre=[];skip=False
        for arg in args:
            if skip:skip=False;continue
            if arg=='-o':skip=True;continue
            if arg=='-c':continue
            pre.append(arg)
        dep=OUT/('preflight-'+str(index)+'.d')
        command('preflight-'+str(index),pre+['-M','-MT',str(obj),'-MF',str(dep)],30,entry['directory'])
        paths=dependencies(dep,entry['directory']);mapping=closure_guard(paths);union.update(mapping)
        r['preflight_per_TU'][entry['file']]={'depfile':pin(dep),'paths':paths,'inputs':mapping,'command':args,'object_path':str(obj)}
        save()
    r['actual_preflight_header_union']=union;r['all22_preflight_complete']=True;save()
    command('serial-build',replace(plan['build_commands']['build']),1200)
    actual={};objects={}
    for source,pre in r['preflight_per_TU'].items():
        obj=Path(pre['object_path']);dep=Path(str(obj)+'.d')
        if not obj.is_file()or obj.is_symlink()or not dep.is_file()or dep.is_symlink():raise ValueError('retained-actual-object-and-d-required')
        paths=dependencies(dep,OUT/'ndk')
        if paths!=pre['paths']:raise ValueError('actual-differs-from-preflight:'+source)
        closure_guard(paths);actual[source]={'object':pin(obj),'depfile':pin(dep),'header_count':len(paths),'matches_preflight':True};objects[str(obj.resolve())]=pin(obj)
    r['actual_compiler_depfiles']=actual;r['actual_link_inputs']=actual_link_inputs(objects)
    if str(Path(plan['shared_runtime']).resolve())not in r['actual_link_inputs']:raise ValueError('actual-link-must-account-for-shared-runtime')
    if not set(objects)<=set(r['actual_link_inputs']):raise ValueError('every22-object-must-appear-in-actual-link-trace')
    r['all14_math_compiled_by_NDK']=all(source in actual for source in plan['math_translation_units'])
    r['GNU_or_WASM_object_reuse']=False
    elf=OUT/'ndk/libwalkthu_basalt_batch_v2.so'
    command('inspect', [plan['python'],'-B',str(HERE/'inspect.py'),'--platform','android',str(elf)],30)
    r['ELF']=pin(elf);r['inspection']=json.loads((OUT/'inspect.log').read_text())
    runtime=Path(plan['shared_runtime'])
    with runtime.open('rb')as stream:runtime_header=stream.read(64)
    if len(runtime_header)!=64 or runtime_header[:6]!=b'\x7fELF\x02\x01'or struct.unpack_from('<HH',runtime_header,16)!=(3,183):raise ValueError('shared-runtime-must-be-AArch64-ELF64')
    r['separately_required_packaged_shared_runtime']={**pin(runtime),'ELF64_AArch64_shared_header_checked':True,'loaded':False}
    closure_guard(union)
    manifest={'schema':'walkthu-native-basalt-arm64-source-build-artifact/v1','abi':'arm64-v8a','target':'aarch64-none-linux-android24','library_name':'libwalkthu_basalt_batch_v2.so','ELF':r['ELF'],'shared_runtime':r['separately_required_packaged_shared_runtime'],'objects':r['actual_compiler_depfiles'],'source_header_union_sha256':hashlib.sha256(json.dumps(union,sort_keys=True,separators=(',',':')).encode()).hexdigest(),'fresh_objects':22,'fresh_math_objects':14,'reused_objects':0,'Android_executed':False,'loaded':False,'native_qualified':False,'physical_accuracy':None}
    manifest_path=OUT/'artifact-manifest.json';manifest_path.write_text(json.dumps(manifest,indent=2)+'\n');r['artifact_manifest']=pin(manifest_path)
    r['status']='passed-NDK-arm64-v2-build-and-static-ELF-inspection-only'
except BaseException as error:
    r.update(status='failed',error={'type':type(error).__name__,'reason':str(error)[:400]});raise
finally:
    r['elapsed_s']=time.monotonic()-START;save()
