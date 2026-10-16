"""MIT. Source-text-only additive patch; never modify baseline/SDK/cache inputs."""
import argparse
import difflib
import hashlib
import json
from pathlib import Path

HERE=Path(__file__).resolve().parent
BASE=Path('/workspace/scratch/basalt-incremental-support-external/port/sqrt_keypoint_vio.cpp')
BASE_SHA='584631d11fce636774536a60fde9a842118ecdfc55ad24a0afda27106ca51142'
REACTOR=BASE.parent/'reactor.cpp'
REACTOR_SHA='1930fe7264aa6daf22fcd68ab4330b9bf903a8dfeb6138b7a729487a7c5bc12f'
OWN_FILES=('residual_abi.h','residual_observer.inc','residual_collector.h','residual_bridge.cpp','residual_serializer.h','residual_integration.h')


def digest(body): return hashlib.sha256(body).hexdigest()


def additions(helper):
    return [
      ('#include "observer_abi.h"', '#include "observer_abi.h"\n#include "residual_abi.h"\n#include <basalt/utils/ba_utils.h>\n#include <algorithm>\n#include <cmath>\n#include <type_traits>'),
      ('namespace basalt {', helper+'\nnamespace basalt {'),
      ('  walkthuObserveCurrentGraph(this, opt_flow_meas->t_ns, 0, lmdb, *opt_flow_meas);',
       '  walkthuObserveCurrentGraph(this, opt_flow_meas->t_ns, 0, lmdb, *opt_flow_meas);\n'
       '  walkthuObserveCurrentReprojection(static_cast<const BundleAdjustmentBase<Scalar>&>(*this), this, opt_flow_meas->t_ns, 0, *opt_flow_meas);'),
      ('  walkthuObserveCurrentGraph(this, opt_flow_meas->t_ns, 1, lmdb, *opt_flow_meas);',
       '  walkthuObserveCurrentGraph(this, opt_flow_meas->t_ns, 1, lmdb, *opt_flow_meas);\n'
       '  walkthuObserveCurrentReprojection(static_cast<const BundleAdjustmentBase<Scalar>&>(*this), this, opt_flow_meas->t_ns, 1, *opt_flow_meas);')]


def instrument(original,helper):
    return apply_additions(original,additions(helper))


def reactor_additions():
    return [
      ('#include "diagnostics.h"', '#include "diagnostics.h"\n#include "residual_integration.h"'),
      ('      std::move(observerPacket), current->scope, current->handle);',
       '      std::move(observerPacket), current->scope, current->handle);\n'
       '  value["current_observation_reprojection"] = walkthu_geometric::optional_extension(\n'
       '      current->estimator.get(), target, value.at("source_support_observer"),\n'
       '      current->scope.at("frame_epoch").get<std::string>(), current->handle);'),
      ('    session->estimator->out_state_queue = &session->outputs;',
       '    walkthu_geometric::register_actual_engine(session->estimator.get());\n'
       '    session->estimator->out_state_queue = &session->outputs;'),
      ('    current.reset(); return reply("destroyed", 0);',
       '    walkthu_geometric::retire_actual_engine(current->estimator.get());\n'
       '    current.reset(); return reply("destroyed", 0);')]


def apply_additions(original,changes):
    output=original
    for before,after in changes:
        if output.count(before)!=1: raise ValueError('nonunique insertion boundary')
        output=output.replace(before,after,1)
    restored=output
    for before,after in reversed(changes):
        if restored.count(after)!=1: raise ValueError('nonunique removal boundary')
        restored=restored.replace(after,before,1)
    if restored!=original: raise ValueError('baseline source not reconstructed exactly')
    return output


def prepare(output):
    output=Path(output).absolute()
    if any(p.is_symlink() or (p/'.git').exists() for p in (output,*output.parents)):
        raise ValueError('fresh external output required, no worktree/symlink ancestors')
    raw=BASE.read_bytes()
    if digest(raw)!=BASE_SHA: raise ValueError('completed incremental observer source differs')
    reactor=REACTOR.read_bytes()
    if digest(reactor)!=REACTOR_SHA: raise ValueError('completed incremental reactor source differs')
    helper=(HERE/'residual_observer.inc').read_text()
    text=instrument(raw.decode(),helper)
    reactor_text=apply_additions(reactor.decode(),reactor_additions())
    patch=''.join(difflib.unified_diff(raw.decode().splitlines(True),text.splitlines(True),
        fromfile='completed-observer/sqrt_keypoint_vio.cpp',tofile='residual-observer/sqrt_keypoint_vio.cpp',n=0))
    reactor_patch=''.join(difflib.unified_diff(reactor.decode().splitlines(True),reactor_text.splitlines(True),
        fromfile='completed-observer/reactor.cpp',tofile='residual-observer/reactor.cpp',n=0))
    output.mkdir(parents=True,exist_ok=False)
    (output/'sqrt_keypoint_vio.cpp').write_text(text)
    (output/'reactor.cpp').write_text(reactor_text)
    for name in OWN_FILES: (output/name).write_bytes((HERE/name).read_bytes())
    # Every retained original function/body reconstructs byte-for-byte; original
    # class/header, existing support ABI, config and gates were not changed.
    receipt={'schema':'walkthu-geometric-residual-source-preparation-v1',
        'baseline_cpp_sha256':BASE_SHA,'instrumented_cpp_sha256':digest(text.encode()),
        'baseline_reactor_sha256':REACTOR_SHA,'instrumented_reactor_sha256':digest(reactor_text.encode()),
        'reactor_patch_sha256':digest(reactor_patch.encode()),
        'patch_sha256':digest(patch.encode()),'exact_baseline_reconstruction':True,
        'header_layout_or_existing_observer_ABI_changed':False,
        'upstream_cache_or_canonical_runtime_modified':False,'compiler_or_target_import_or_rows':False,
        'prepared':{p.name:digest(p.read_bytes()) for p in output.iterdir() if p.is_file()}}
    (output/'residual-observer.patch').write_text(patch)
    (output/'residual-reactor.patch').write_text(reactor_patch)
    (output/'preparation.json').write_text(json.dumps(receipt,indent=2)+'\n')
    return receipt,patch


if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__); parser.add_argument('--output',required=True)
    result,_=prepare(parser.parse_args().output)
    print(json.dumps(result))
