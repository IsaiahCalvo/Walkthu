"""MIT. Prepare a fresh observer CPP; no imports of source/build helpers or execution."""
import argparse
import difflib
import hashlib
import json
from pathlib import Path

HERE = Path(__file__).resolve().parent
SOURCE = Path('/workspace/scratch/basalt-geometric-residual-observer-external/backend-v1/port/sqrt_keypoint_vio.cpp')
SHA = '60054bc337f11278a7b2903f0370145533b106e9474248e3c105e8be76a597c4'
BEGIN = '\n// BEGIN WALKTHU CONTINUITY ADDITION\n'
END = '// END WALKTHU CONTINUITY ADDITION\n'


def transform(text):
    additions = []
    def after(anchor, code):
        nonlocal text
        if text.count(anchor) != 1:
            raise ValueError('exact-unique-source-anchor')
        block = BEGIN + code + '\n' + END
        text = text.replace(anchor, anchor + block)
        additions.append(block)
    after('#include "residual_abi.h"', '#include "continuity_abi.h"\n#include "snapshot.h"\n#include <atomic>\nstatic std::atomic<uint64_t> walkthu_next_engine_generation{0};')
    after('  incremental = std::make_unique<IncrementalWorker>();',
          '  incremental->continuity_generation = walkthu_next_engine_generation.fetch_add(1) + 1;\n'
          '  if (walkthu_basalt_continuity_v1)\n'
          '    walkthu_basalt_continuity_v1(this, incremental->continuity_generation, -1, 1, -1, incremental->continuity_generation <= 64, true, 0);')
    after('        initialized = true;',
          '        if (walkthu_basalt_continuity_v1)\n          walkthu_basalt_continuity_v1(this, incremental->continuity_generation, curr_frame->t_ns, 2, -1, true, true, 0);')
    anchor = '  walkthuObserveCurrentGraph(this, opt_flow_meas->t_ns, 0, lmdb, *opt_flow_meas);'
    if text.count(anchor) != 1:
        raise ValueError('exact-frame-begin-anchor')
    block = BEGIN + '  if (walkthu_basalt_continuity_v1)\n    walkthu_basalt_continuity_v1(this, incremental->continuity_generation, opt_flow_meas->t_ns, 3, -1, true, true, 0);\n' + END
    text = text.replace(anchor, block + anchor); additions.append(block)
    after('  walkthuObserveCurrentGraph(this, opt_flow_meas->t_ns, 1, lmdb, *opt_flow_meas);',
          '  if (walkthu_basalt_continuity_v1)\n    walkthu_basalt_continuity_v1(this, incremental->continuity_generation, opt_flow_meas->t_ns, 7, -1, true, true, 0);')
    after('        backup();',
          '        const auto walkthu_trial_snapshot = walkthu_continuity::capture(frame_states, frame_poses, lmdb);\n'
          '        if (walkthu_basalt_continuity_v1)\n'
          '          walkthu_basalt_continuity_v1(this, incremental->continuity_generation, last_state_t_ns, 4, it, walkthu_trial_snapshot.complete, true, walkthu_trial_snapshot.bytes.size());')
    after('        if (step_is_successful) {',
          '          if (walkthu_basalt_continuity_v1)\n'
          '            walkthu_basalt_continuity_v1(this, incremental->continuity_generation, last_state_t_ns, 5, it, walkthu_trial_snapshot.complete, true, walkthu_trial_snapshot.bytes.size());')
    after('          restore();',
          '          const auto walkthu_restored_snapshot = walkthu_continuity::capture(frame_states, frame_poses, lmdb);\n'
          '          if (walkthu_basalt_continuity_v1)\n'
          '            walkthu_basalt_continuity_v1(this, incremental->continuity_generation, last_state_t_ns, 6, it,\n'
          '                walkthu_trial_snapshot.complete && walkthu_restored_snapshot.complete,\n'
          '                walkthu_trial_snapshot.equals(walkthu_restored_snapshot), walkthu_restored_snapshot.bytes.size());')
    return text, additions


def prepare_wrapper(output):
    wrapper_path = Path('/workspace/scratch/basalt-geometric-residual-observer-external/mono-quality-backend-v1/port/reactor.cpp')
    text = wrapper_path.read_text()
    expected = '62b7acd09c8b849f472b08fc6818b089f3129807626397146d7ba018cdc8d0f3'
    if hashlib.sha256(text.encode()).hexdigest() != expected:
        raise ValueError('pinned-mono-wrapper')
    original = text
    blocks = []
    def after(anchor, addition):
        nonlocal text
        if text.count(anchor) != 1: raise ValueError('wrapper-anchor')
        block = BEGIN + addition + '\n' + END
        text = text.replace(anchor, anchor + block); blocks.append(block)
    after('#include "residual_integration.h"', '#include "continuity_collector.h"')
    after('    walkthu_geometric::register_actual_engine(session->estimator.get());',
          '    require(walkthu_continuity::collector().start(session->estimator.get()), "continuity-registration-failed");')
    after('    usedWorlds.insert(command["frame_epoch"].get<std::string>()); current = std::move(session);',
          '    const auto continuity_registration = walkthu_continuity::collector().registration(\n'
          '      current->estimator.get(), walkthu_observer::collector().registeredEpoch(current->estimator.get()),\n'
          '      walkthu_geometric::collector().registeredEpoch(current->estimator.get()), current->handle, current->scope,\n'
          '      Json{{"calibration_sha256",WALKTHU_GEOMETRIC_CALIBRATION_SHA256},\n'
          '           {"config_sha256",WALKTHU_GEOMETRIC_CONFIG_SHA256},\n'
          '           {"image_processing_identity",WALKTHU_GEOMETRIC_IMAGE_PROCESSING_IDENTITY}});\n'
          '    require(continuity_registration.is_object() && continuity_registration.at("complete")==true, "continuity-creation-binding-failed");')
    old_return = '    return reply("created", 0, Json{{"handle", current->handle}});'
    new_return = '    return reply("created", 0, Json{{"handle", current->handle}, {"continuity_registration",continuity_registration}});'
    if text.count(old_return) != 1: raise ValueError('creation-sidecar-anchor')
    text = text.replace(old_return, new_return)
    after('    walkthu_geometric::retire_actual_engine(current->estimator.get());',
          '    auto continuity_retirement = walkthu_continuity::collector().retirement(current->estimator.get());\n'
          '    require(continuity_retirement.is_object() && continuity_retirement.at("retired")==true, "continuity-retire-failed");\n'
          '    continuity_retirement["pending_camera_discarded"] = bool(current->pending);\n'
          '    continuity_retirement["eof_finished"] = current->closed;\n'
          '    if (current->pending) continuity_retirement["complete"] = false;')
    retire_return = '    current.reset(); return reply("destroyed", 0);'
    new_retire_return = '    current.reset(); return reply("destroyed", 0, Json{{"continuity_retirement",continuity_retirement}});'
    if text.count(retire_return)!=1: raise ValueError('retirement-sidecar-anchor')
    text=text.replace(retire_return,new_retire_return)
    anchor = '  current->lastCanonical = current->pendingCanonical; current->pending.reset(); current->pendingCanonical.clear();'
    block = BEGIN + '  value["solver_continuity"] = walkthu_continuity::collector().seal(\n    current->estimator.get(), target, value.at("source_support_observer"), current->handle, current->scope, value.at("current_observation_reprojection"));\n' + END
    if text.count(anchor) != 1: raise ValueError('emission-sidecar-anchor')
    text = text.replace(anchor, block + anchor); blocks.append(block)
    stripped = text.replace(new_return, old_return).replace(new_retire_return, retire_return)
    for block in blocks: stripped = stripped.replace(block, '')
    if stripped != original: raise ValueError('wrapper-exact-original-proof')
    (output / 'reactor.cpp').write_text(text)
    (output / 'reactor.patch').write_text(''.join(difflib.unified_diff(original.splitlines(True), text.splitlines(True), fromfile='mono-observed/reactor.cpp', tofile='continuity/reactor.cpp')))
    helpers = {
      'collector.h': Path('/workspace/scratch/basalt-incremental-support-external/port/collector.h'),
      'residual_collector.h': HERE.parent.parent / 'basalt-geometric-residual-observer/residual_collector.h',
      'diagnostics.h': Path('/workspace/scratch/indoor-basalt-incremental-support/experiments/basalt-incremental-support/diagnostics.h'),
      'residual_integration.h': HERE.parent.parent / 'basalt-geometric-residual-observer/residual_integration.h',
      'residual_serializer.h': HERE.parent.parent / 'basalt-geometric-residual-observer/residual_serializer.h',
      'residual_bridge.cpp': Path('/workspace/scratch/basalt-geometric-residual-observer-external/backend-v1/port/residual_bridge.cpp'),
      'bridge.cpp': Path('/workspace/scratch/basalt-incremental-support-external/port/bridge.cpp'),
      'bridge.h': Path('/workspace/scratch/basalt-incremental-support-external/port/bridge.h'),
      'observer_abi.h': Path('/workspace/scratch/basalt-incremental-support-external/port/observer_abi.h'),
      'residual_abi.h': HERE.parent.parent / 'basalt-geometric-residual-observer/residual_abi.h',
    }
    evidence = {}
    for name, path in helpers.items():
        data = path.read_text(); changed = data
        if name == 'collector.h':
            addition = '  uint64_t registeredEpoch(const void* owner) {\n    std::lock_guard<std::mutex> lock(mutex_);\n    const auto found=owners_.find(owner); return found==owners_.end()?0:found->second.local_epoch;\n  }\n'
            anchor = ' public:\n'
        elif name == 'residual_collector.h':
            addition = '  uint64_t registeredEpoch(const void* owner) {\n    std::lock_guard<std::mutex> lock(mutex_);\n    const auto found=owners_.find(owner); return found==owners_.end()?0:found->second.epoch;\n  }\n'
            anchor = ' public:\n'
        else: addition = ''
        if addition:
            if data.count(anchor)!=1: raise ValueError('collector-accessor-anchor')
            changed=data.replace(anchor,anchor+addition)
            if changed.replace(addition,'')!=data: raise ValueError('accessor-only-proof')
        (output/name).write_text(changed)
        evidence[name]={'source':str(path),'original_sha256':hashlib.sha256(data.encode()).hexdigest(),
                        'prepared_sha256':hashlib.sha256(changed.encode()).hexdigest(),'accessor_only_addition':bool(addition)}
    for name in ['core.h','continuity_collector.h']:
        (output/name).write_bytes((HERE/name).read_bytes())
    return {'original_sha256':expected,'prepared_sha256':hashlib.sha256(text.encode()).hexdigest(),
            'original_exact_after_removing_additions_and_sidecar_return':True,'helpers':evidence,
            'source_callbacks_registered_before_initialize':True,
            'all_collector_class_definitions_require_fresh_bridge_and_wrapper_compilation':True}


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--output', type=Path, required=True)
    args = parser.parse_args()
    raw = SOURCE.read_bytes()
    if hashlib.sha256(raw).hexdigest() != SHA:
        raise ValueError('pinned-observed-source')
    original = raw.decode()
    changed, additions = transform(original)
    stripped = changed
    for addition in additions:
        if stripped.count(addition) != 1:
            raise ValueError('exact-addition-proof')
        stripped = stripped.replace(addition, '')
    if stripped != original:
        raise ValueError('original-full-source-not-restored')
    args.output.mkdir(parents=True, exist_ok=False)
    header_path = Path('/workspace/scratch/basalt-vio-incremental-external/port/include/basalt/vi_estimator/sqrt_keypoint_vio.h')
    header = header_path.read_text()
    if hashlib.sha256(header.encode()).hexdigest() != 'dba7d5863d2acc9b3649bfdf3798e3c332012331f1001d53e8fd06f91fe916e6': raise ValueError('pinned-worker-header')
    anchor = '  struct IncrementalWorker {\n'
    if header.count(anchor) != 1: raise ValueError('worker-header-anchor')
    added = '    uint64_t continuity_generation = 0; // Source-owned lifetime, never caller input.\n'
    new_header = header.replace(anchor, anchor + added)
    if new_header.replace(added, '') != header: raise ValueError('worker-header-exact-proof')
    header_output = args.output / 'include/basalt/vi_estimator/sqrt_keypoint_vio.h'
    header_output.parent.mkdir(parents=True)
    header_output.write_text(new_header)
    (args.output / 'sqrt_keypoint_vio.cpp').write_text(changed)
    patch = ''.join(difflib.unified_diff(original.splitlines(True), changed.splitlines(True), fromfile='original-observed/sqrt_keypoint_vio.cpp', tofile='trial-continuity/sqrt_keypoint_vio.cpp'))
    (args.output / 'continuity.patch').write_text(patch)
    for name in ['continuity_abi.h', 'snapshot.h']:
        (args.output / name).write_bytes((HERE / name).read_bytes())
    proof = {'original_sha256': SHA, 'prepared_sha256': hashlib.sha256(changed.encode()).hexdigest(),
             'whole_original_source_exact_after_removing_additions': True,
             'worker_header_original_sha256': hashlib.sha256(header.encode()).hexdigest(),
             'worker_header_prepared_sha256': hashlib.sha256(new_header.encode()).hexdigest(),
             'outer_estimator_layout_changed': False,
             'nested_worker_adds_only_source_owned_generation': True,
             'addition_blocks': len(additions), 'numerical_equations_modified': False,
             'executed_or_compiled': False}
    proof['wrapper'] = prepare_wrapper(args.output)
    (args.output / 'source-proof.json').write_text(json.dumps(proof, indent=2) + '\n')


if __name__ == '__main__':
    main()
