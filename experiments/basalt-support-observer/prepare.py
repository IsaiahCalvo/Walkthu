"""Exact-source metadata-only copy/patch generator; never edits upstream cache."""
import argparse,difflib,hashlib,json
from pathlib import Path

HERE=Path(__file__).resolve().parent
ORIGINAL=Path('/workspace/scratch/basalt-runtime-external/source/src/vi_estimator/sqrt_keypoint_vio.cpp')
EXPECTED='141dc9747dfb60e19e8ab93eab3b5600a6bb95fc249afdd5e15f4d844276c5c9'


def sha(path):return hashlib.sha256(Path(path).read_bytes()).hexdigest()


def additions(helper):
    return [
      ('namespace basalt {', '#include "observer_abi.h"\n#include <cstdint>\n#include <limits>\n#include <vector>\n\nextern "C" void walkthu_basalt_raw_imu(int64_t) __attribute__((weak));\nextern "C" void walkthu_basalt_emit(int64_t) __attribute__((weak));\n\n'+helper+'\nnamespace basalt {'),
      ('  imu_data_queue.pop(data);', '  imu_data_queue.pop(data);\n  if (data && walkthu_basalt_raw_imu) walkthu_basalt_raw_imu(data->t_ns);\n  if (data && walkthu_basalt_support_raw_imu_v1)\n    walkthu_basalt_support_raw_imu_v1(this, data->t_ns);'),
      ('  if (Scalar(connected0) / (connected0 + unconnected_obs0.size()) <', '  walkthuObserveCurrentGraph(this, opt_flow_meas->t_ns, 0, lmdb, *opt_flow_meas);\n\n  if (Scalar(connected0) / (connected0 + unconnected_obs0.size()) <'),
      ('  optimize_and_marg(num_points_connected, lost_landmaks);', '  optimize_and_marg(num_points_connected, lost_landmaks);\n  walkthuObserveCurrentGraph(this, opt_flow_meas->t_ns, 1, lmdb, *opt_flow_meas);'),
      ('    out_state_queue->push(data);','    if (walkthu_basalt_emit) walkthu_basalt_emit(data->t_ns);\n    if (walkthu_basalt_support_emit_v1)\n      walkthu_basalt_support_emit_v1(this, data->t_ns);\n    out_state_queue->push(data);'),
      ('  if (opt_started || frame_states.size() > 4) {','  if (walkthu_basalt_support_optimizer_begin_v1)\n    walkthu_basalt_support_optimizer_begin_v1(\n        this, last_state_t_ns, opt_started || frame_states.size() > 4,\n        frame_states.size());\n\n  if (opt_started || frame_states.size() > 4) {'),
      ('        error_total = lqr->linearizeProblem(&numerically_valid);','        error_total = lqr->linearizeProblem(&numerically_valid);\n        if (walkthu_basalt_support_linearization_v1)\n          walkthu_basalt_support_linearization_v1(\n              this, last_state_t_ns, it, numerically_valid,\n              static_cast<double>(error_total));'),
      ('    // TODO: call filterOutliers at least once (also for CG version)','    if (walkthu_basalt_support_optimizer_finish_v1)\n      walkthu_basalt_support_optimizer_finish_v1(\n          this, last_state_t_ns, converged, terminated, it, it_rejected,\n          message.data(), message.size());\n\n    // TODO: call filterOutliers at least once (also for CG version)'),
    ]


def instrument(original,helper):
    text=original
    replacements=additions(helper)
    for before,after in replacements:
        if text.count(before)!=1:raise ValueError('Insertion boundary not unique')
        text=text.replace(before,after,1)
    restored=text
    for before,after in reversed(replacements):
        if restored.count(after)!=1:raise ValueError('Removal boundary not unique')
        restored=restored.replace(after,before,1)
    if restored!=original:raise ValueError('Original math/source failed exact reconstruction')
    return text


def external_root(path):
    result=Path(path).resolve()
    if any((p/'.git').exists()for p in [result,*result.parents]):raise ValueError('External source/build/output must stay outside Git')
    return result


def main():
    parser=argparse.ArgumentParser();parser.add_argument('--external',required=True);args=parser.parse_args()
    root=external_root(args.external);root.mkdir(parents=True,exist_ok=True)
    if sha(ORIGINAL)!=EXPECTED:raise ValueError('Original source changed')
    original=ORIGINAL.read_text();helper=(HERE/'graph_observer.inc').read_text();text=instrument(original,helper)
    target=root/'sqrt_keypoint_vio.cpp';target.write_text(text)
    (root/'observer_abi.h').write_bytes((HERE/'observer_abi.h').read_bytes())
    patch=''.join(difflib.unified_diff(original.splitlines(keepends=True),text.splitlines(keepends=True),fromfile='original/src/vi_estimator/sqrt_keypoint_vio.cpp',tofile='observed/src/vi_estimator/sqrt_keypoint_vio.cpp',n=0))
    (HERE/'support-observer.patch').write_text(patch)
    result={'original_sha256':EXPECTED,'instrumented_sha256':sha(target),
            'header_sha256':sha(root/'observer_abi.h'),'helper_sha256':sha(HERE/'graph_observer.inc'),
            'patch_sha256':hashlib.sha256(patch.encode()).hexdigest(),
            'exact_original_reconstruction':True,'diff_context_lines':0,'upstream_tree_modified':False,
            'estimator_math_or_config_or_gate_changed':False,'target':str(target),
            'source_sensor_reference_rows_read':False}
    (HERE/'results/source-preparation.json').write_text(json.dumps(result,indent=2)+'\n')
    print(json.dumps(result))

if __name__=='__main__':main()
