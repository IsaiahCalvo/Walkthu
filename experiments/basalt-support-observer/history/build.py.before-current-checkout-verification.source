"""Serial bounded native build; reuse13 byte-identical original archive members."""
import argparse,hashlib,json,re,shlex,shutil,subprocess,time
from execution import Budget,save_previous,capacity,FILE_CAP,TREE_CAP,FREE_RESERVE
from pathlib import Path

HERE=Path(__file__).resolve().parent
BASE=Path('/workspace/scratch/basalt-runtime-external')


def sha(path):return hashlib.sha256(Path(path).read_bytes()).hexdigest()


def verify_component():
    frozen=json.loads((HERE/'source-freeze.json').read_text())
    if any(sha(p)!=h for p,h in frozen['files_sha256'].items()):raise ValueError('Frozen observer component changed')
    return frozen


def outside_git(path):
    path=Path(path).resolve()
    if any((p/'.git').exists()for p in [path,*path.parents]):raise ValueError('External build required')
    return path


def archive_members(path):
    names=subprocess.run(['ar','t',str(path)],check=True,text=True,capture_output=True).stdout.splitlines()
    if len(names)!=len(set(names))or any(not re.fullmatch(r'[a-zA-Z0-9_.]+',name)for name in names):raise ValueError('Unexpected archive members')
    return {name:hashlib.sha256(subprocess.run(['ar','p',str(path),name],check=True,capture_output=True).stdout).hexdigest()for name in names}


def main():
    parser=argparse.ArgumentParser();parser.add_argument('--external',required=True);args=parser.parse_args()
    ledger_path=HERE/'results/build-attempts.json'
    outcome=HERE/'results/build.json';save_previous(outcome)
    pending={'status':'pending','commands':[],'budget_s':900}
    outcome.write_text(json.dumps(pending,indent=2)+'\n')
    try:
        root=outside_git(args.external);root.mkdir(parents=True,exist_ok=True)
        pending['source_component_sha256']=sha(HERE/'source-freeze.json')
        budget=Budget(ledger_path,900)
    except Exception as error:
        pending.update(status='failed',failure_type=type(error).__name__,failure=str(error),budget_initialization_failed=True)
        outcome.write_text(json.dumps(pending,indent=2)+'\n');return 1
    attempt_id=budget.id;start=budget.start;prior=budget.prior
    result={'attempt_id':attempt_id,'status':'pending','commands':[],'prior_wall_s':prior,'wall_s':0,
            'budget_s':900,'jobs':1,'source_component_sha256':sha(HERE/'source-freeze.json'),
            'file_cap_bytes':FILE_CAP,'artifact_tree_cap_bytes':TREE_CAP,'free_disk_reserve_bytes':FREE_RESERVE}
    outcome.write_text(json.dumps(result,indent=2)+'\n')
    build=root/('build-'+attempt_id);build.mkdir(exist_ok=False)

    def run(command,label):
        log=HERE/'results'/('build-'+attempt_id+'-'+label+'.log')
        record=budget.run(command,log,root,label)
        result['commands'].append(record)
        outcome.write_text(json.dumps(result,indent=2)+'\n')
        if record['exit_code']!=0 or record['timed_out']:raise RuntimeError('Build command failed: '+label)
        return record

    try:
        verify_component()
        method=json.loads((HERE/'method-freeze.json').read_text())
        if any(sha(p)!=h for p,h in method['files_sha256'].items()):raise ValueError('Full method changed before build')
        source=root/'sqrt_keypoint_vio.cpp'
        if not source.exists():raise ValueError('Prepared metadata-only source required')
        compile_db=BASE/'authored-build/compile_commands.json'
        row=next(row for row in json.loads(compile_db.read_text())if Path(row['file']).name=='sqrt_keypoint_vio.cpp')
        original=shlex.split(row['command']);compiler=original[0]
        flags=[];index=1
        while index<len(original):
            if original[index]in {'-o','-c'}:index+=2;continue
            flags.append(original[index]);index+=1
        # Same compiler/flags/includes; only input/output files change.
        result['compiler_path']=str(Path(compiler).resolve());result['compiler_sha256']=sha(Path(compiler).resolve())
        result['original_compile_database_sha256']=sha(compile_db)
        result['compiler_version']=subprocess.run([compiler,'--version'],capture_output=True,text=True,check=True).stdout.splitlines()[0]
        header_paths=set()
        sources=[HERE/'test_collector.cpp',HERE/'bridge.cpp',HERE/'estimate.cpp',source]
        for number,translation_unit in enumerate(sources):
            dependency_file=build/('headers-'+str(number)+'.d')
            run([compiler,*flags,'-I'+str(HERE),'-M','-MF',dependency_file,'-MT','observer',translation_unit], 'headers-'+str(number))
            dependency_text=dependency_file.read_text().replace('\\\n',' ')
            if ':' not in dependency_text:raise ValueError('Missing dependency target')
            for dependency in shlex.split(dependency_text.split(':',1)[1]):
                path=Path(dependency)
                if not path.is_absolute():path=Path(row['directory'])/path
                if not path.is_file():raise ValueError('Missing compile dependency')
                header_paths.add(path)
        header_hashes={str(path):sha(path)for path in sorted(header_paths)}
        header_record={'phase':'actual preprocessor dependency closure before native compilation','files_sha256':header_hashes,
                       'translation_units':[str(path)for path in sources],'system_headers_included':True}
        header_receipt=HERE/'results'/('compiled-header-closure-'+attempt_id+'.json')
        header_receipt.write_text(json.dumps(header_record,indent=2)+'\n')
        result['pre_compile_header_closure_sha256']=sha(header_receipt)
        result['pre_compile_header_file_count']=len(header_hashes)
        unit=build/'test_collector';unit_command=[compiler,*flags,'-I'+str(HERE),str(HERE/'test_collector.cpp'),'-pthread','-o',str(unit)]
        run(unit_command,'collector-compile');run([unit],'collector-checks')
        for name in ['bridge','estimate']:
            run([compiler,*flags,'-I'+str(HERE),'-c',str(HERE/(name+'.cpp')),'-o',str(build/(name+'.cpp.o'))],name+'-compile')
        object_path=build/'sqrt_keypoint_vio.cpp.o'
        run([compiler,*flags,'-c',str(source),'-o',str(object_path)],'original-backend-observer-compile')
        archive=BASE/'authored-build/backend/libbasalt_headless_subset.a';before=archive_members(archive)
        if set(before)!={'landmark_block.cpp.o','linearization_abs_qr.cpp.o','linearization_abs_sc.cpp.o','linearization_base.cpp.o','linearization_rel_sc.cpp.o','ba_base.cpp.o','landmark_database.cpp.o','marg_helper.cpp.o','sc_ba_base.cpp.o','sqrt_ba_base.cpp.o','time_utils.cpp.o','vio_config.cpp.o','system_utils.cpp.o','sqrt_keypoint_vio.cpp.o'}:raise ValueError('Unexpected original backend closure')
        updated=build/'libbasalt_support_observer.a';shutil.copyfile(archive,updated)
        run(['ar','rcs',updated,object_path],'replace-one-observer-member')
        after=archive_members(updated)
        unchanged={name:before[name]==after.get(name)for name in before if name!='sqrt_keypoint_vio.cpp.o'}
        if not all(unchanged.values())or len(after)!=len(before):raise ValueError('Unchanged math member proof failed')
        result['archive_members_before_sha256']=before;result['archive_members_after_sha256']=after
        result['unchanged_other_math_members']=unchanged
        binary=build/'basalt_support_estimate'
        tbb=BASE/'authored-build/gnu_14.2_cxx17_64_release'
        run([compiler,'-O1','-DNDEBUG',build/'estimate.cpp.o',build/'bridge.cpp.o',updated,
             BASE/'authored-build/fmt/libfmt.a',tbb/'libtbb.so','-Wl,-rpath,'+str(tbb),'-pthread','-o',binary],'candidate-link')
        verify_component()
        if any(sha(path)!=digest for path,digest in method['files_sha256'].items()):raise ValueError('Full method changed during build')
        if any(sha(path)!=digest for path,digest in header_hashes.items()):raise ValueError('Actual compile headers changed during build')
        result['actual_compile_header_hashes_unchanged']=True
        result.update(status='complete',binary=str(binary),binary_sha256=sha(binary),
                      backend_archive_sha256=sha(updated),source_hashes_unchanged=True)
    except Exception as error:
        result.update(status='failed',failure_type=type(error).__name__,failure=str(error))
    result['wall_s']=time.monotonic()-start;result['cumulative_wall_s']=prior+result['wall_s']
    result['within_budget']=result['cumulative_wall_s']<=900
    if not result['within_budget']:result['status']='failed'
    budget.close(result['status'])
    result['wall_s']=budget.attempt['wall_s'];result['cumulative_wall_s']=budget.attempt['cumulative_wall_s']
    result['within_budget']=budget.attempt['within_budget']
    if not result['within_budget']:result['status']='failed'
    result['attempt_ledger_sha256']=sha(ledger_path)
    result['no_child_running']=budget.attempt['no_child_running']
    outcome.write_text(json.dumps(result,indent=2)+'\n')
    print(json.dumps({key:result[key]for key in ['attempt_id','status','wall_s','cumulative_wall_s','within_budget']}))
    return 0 if result['status']=='complete'else 1

if __name__=='__main__':raise SystemExit(main())
