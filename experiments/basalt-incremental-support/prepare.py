"""Generate a separate observer-enabled incremental kernel/ABI; never mutate cache."""
import argparse,difflib,hashlib,importlib.util,json,shutil
from pathlib import Path

HERE=Path(__file__).resolve().parent
OBSERVER=HERE.parent/'basalt-support-observer'
REACTOR=HERE.parent/'basalt-vio-reactor'
KERNEL=Path('/workspace/scratch/basalt-vio-incremental-external/port')
CPP_SHA='f818abeecd0fece81072c68feb9624c913a2dafd78d5669ae6aad4818f1b434b'
HEADER_SHA='dba7d5863d2acc9b3649bfdf3798e3c332012331f1001d53e8fd06f91fe916e6'
REACTOR_SHA='6bb294bbac073965753ce8ff2220fe7c13d63045a9547d81f3b807e662b6f2f9'
COMPONENT_SHA='e9b479cfd0d4ea7d6bcc76573ace50f4b6aea7cec3808cb50972cc5bb26ee922'


def sha(path):return hashlib.sha256(Path(path).read_bytes()).hexdigest()


def module(name,path):
    spec=importlib.util.spec_from_file_location(name,path);value=importlib.util.module_from_spec(spec)
    spec.loader.exec_module(value);return value


def approved_observer_file(name):
    if sha(OBSERVER/'source-freeze.json')!=COMPONENT_SHA:raise ValueError('Approved observer manifest changed')
    expected=[digest for path,digest in json.loads((OBSERVER/'source-freeze.json').read_text())['files_sha256'].items()
              if '/experiments/basalt-support-observer/'in path and Path(path).name==name]
    if len(expected)!=1 or sha(OBSERVER/name)!=expected[0]:raise ValueError('Approved transitive observer source changed')
    return OBSERVER/name


def replace_once(text,before,after):
    if text.count(before)!=1:raise ValueError('Nonunique source boundary')
    return text.replace(before,after,1)


def observe_incremental(raw,helper):
    helper_path=approved_observer_file('prepare.py')
    observer=module('approved_observer_prepare',helper_path)
    legacy=[('extern "C" void walkthu_basalt_raw_imu(int64_t);\nextern "C" void walkthu_basalt_emit(int64_t);\n\n',''),
            ('  if (data) walkthu_basalt_raw_imu(data->t_ns);\n',''),
            ('    walkthu_basalt_emit(data->t_ns);\n','')]
    bare=raw
    for old,new in legacy:bare=replace_once(bare,old,new)
    observed=observer.instrument(bare,helper)
    restored=observed
    for before,after in reversed(observer.additions(helper)):restored=replace_once(restored,after,before)
    if restored!=bare:raise ValueError('Observer-only removal failed')
    # Reinsert exactly the existing nonnumeric legacy hook declarations/calls.
    restored=replace_once(restored,'namespace basalt {',legacy[0][0]+'namespace basalt {')
    restored=replace_once(restored,'  imu_data_queue.pop(data);','  imu_data_queue.pop(data);\n'+legacy[1][0].rstrip('\n'))
    restored=replace_once(restored,'    out_state_queue->push(data);',legacy[2][0]+'    out_state_queue->push(data);')
    if restored!=raw:raise ValueError('Original incremental numerical source not exact')
    approved_observer_file('prepare.py')
    return observed


def patch_reactor(raw):
    additions=[
      ('#include "common.h"','#include "common.h"\n#include "bridge.h"\n#include "diagnostics.h"\n\n#ifdef WALKTHU_NATIVE_HARNESS\nextern const char* walkthu_native_calibration;\nextern const char* walkthu_native_config;\n#endif'),
      ('  current->lastCanonical = current->pendingCanonical;',
       '  auto observerPacket = walkthu_observer::collector().take(current->estimator.get(), target);\n'
       '  value["source_support_observer"] = walkthu_incremental_support::encode(\n'
       '      std::move(observerPacket), current->scope, current->handle);\n'
       '  current->lastCanonical = current->pendingCanonical;'),
      ('session->calibration = loadCalibration("/run/calibration.json", mode == "mono");',
       '#ifdef WALKTHU_NATIVE_HARNESS\n    session->calibration = loadCalibration(walkthu_native_calibration, mode == "mono");\n#else\n    session->calibration = loadCalibration("/run/calibration.json", mode == "mono");\n#endif'),
      ('basalt::VioConfig config; config.load("/run/config.json");',
       'basalt::VioConfig config;\n#ifdef WALKTHU_NATIVE_HARNESS\n    config.load(walkthu_native_config);\n#else\n    config.load("/run/config.json");\n#endif'),
      ('    session->estimator->out_state_queue = &session->outputs;',
       '    require(walkthu_observer::callbackFaults() == 0, "observer-fault-requires-fresh-module");\n'
       '    require(walkthu_observer::collector().start(session->estimator.get()), "observer-registration-failed");\n'
       '    session->estimator->out_state_queue = &session->outputs;'),
      ('  if (action == "destroy") { current.reset(); return reply("destroyed", 0); }',
       '  if (action == "destroy") {\n'
       '    require(current->outputs.empty(), "observer-destroy-requires-drained-output");\n'
       '    require(walkthu_observer::collector().retire(current->estimator.get()), "observer-retire-requires-drained-metadata");\n'
       '    current.reset(); return reply("destroyed", 0);\n  }'),
    ]
    result=raw
    for before,after in additions:result=replace_once(result,before,after)
    restored=result
    for before,after in reversed(additions):restored=replace_once(restored,after,before)
    if restored!=raw:raise ValueError('Unchanged original reactor reconstruction failed')
    return result


def external(path):
    root=Path(path).resolve()
    if any((p/'.git').exists()for p in [root,*root.parents]):raise ValueError('External preparation required')
    root.mkdir(parents=True,exist_ok=True);return root


def prepare(root):
    root=external(root);port=root/'port';port.mkdir(exist_ok=True)
    cpp=KERNEL/'sqrt_keypoint_vio.cpp';header=KERNEL/'include/basalt/vi_estimator/sqrt_keypoint_vio.h'
    reactor=REACTOR/'reactor.cpp'
    for file,digest in [(cpp,CPP_SHA),(header,HEADER_SHA),(reactor,REACTOR_SHA),(OBSERVER/'source-freeze.json',COMPONENT_SHA)]:
        if sha(file)!=digest:raise ValueError('Pinned completed stage changed: '+str(file))
    component=json.loads((OBSERVER/'source-freeze.json').read_text())
    approved={Path(path).name:digest for path,digest in component['files_sha256'].items()if '/experiments/basalt-support-observer/'in path}
    copied={}
    for name in ['collector.h','bridge.h','bridge.cpp','observer_abi.h','graph_observer.inc']:
        if sha(OBSERVER/name)!=approved[name]:raise ValueError('Approved collector/ABI changed')
        shutil.copyfile(OBSERVER/name,port/name);copied[name]=sha(port/name)
    patched=observe_incremental(cpp.read_text(),(port/'graph_observer.inc').read_text())
    (port/'sqrt_keypoint_vio.cpp').write_text(patched)
    (port/'reactor.cpp').write_text(patch_reactor(reactor.read_text()))
    # Header remains the original completed incremental header; never copy or edit it.
    patch=''.join(difflib.unified_diff(cpp.read_text().splitlines(True),patched.splitlines(True),fromfile='completed-incremental/sqrt_keypoint_vio.cpp',tofile='observed-incremental/sqrt_keypoint_vio.cpp',n=0))
    (HERE/'integration.patch').write_text(patch)
    result={'kind':'source-only observer integration before compiler/sensor/reference rows',
            'original_incremental_cpp_sha256':CPP_SHA,'original_incremental_header_sha256':HEADER_SHA,
            'original_reactor_sha256':REACTOR_SHA,'incremental_cpp_reconstructed_exact':True,
            'reactor_reconstructed_exact':True,'header_or_class_layout_changed':False,
            'copied_approved_observer_bytes_sha256':copied,'patch_sha256':sha(HERE/'integration.patch'),
            'prepared_files_sha256':{str(path):sha(path)for path in sorted(port.iterdir())if path.is_file()},
            'new_tool_or_data_bytes':0,'compiler_or_numerical_code_executed':False,'native_qualified_positions':0}
    (HERE/'results/preparation.json').write_text(json.dumps(result,indent=2)+'\n');return result


if __name__=='__main__':
    parser=argparse.ArgumentParser();parser.add_argument('--external',required=True);args=parser.parse_args()
    result=prepare(args.external);print(json.dumps({'source_prepared':True,'exact_numerical_reconstruction':True,'prepared_file_count':len(result['prepared_files_sha256'])}))
