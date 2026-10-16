"""Bounded source-text reachability audit, not a compiled estimator or calibration test.

Upstream GPL source stays in an external cache and is never imported/executed.
Run with --fetch only to anonymously obtain hash-pinned public text (2MB total cap).
"""
import argparse
import hashlib
import json
import re
import urllib.request
from pathlib import Path

HERE = Path(__file__).resolve().parent
MAX_FILE_BYTES = 1_000_000
MAX_TOTAL_BYTES = 2_000_000


def digest(data):
    return hashlib.sha256(data).hexdigest()


def first_block(text, marker):
    start = text.index(marker) + len(marker)
    start = text.index('{', start)
    depth = 1
    end = start + 1
    while depth:
        depth += (text[end] == '{') - (text[end] == '}')
        end += 1
    return text[start + 1:end - 1]


def inspect(source):
    """Check concrete config→state→Jacobian→update source links without a compiler."""
    findings = {}
    def require(name, condition):
        if not condition:
            raise ValueError('Source contract changed: ' + name)
        findings[name] = True

    opts = source['openvins/ov_msckf/src/state/StateOptions.h']
    state = source['openvins/ov_msckf/src/state/State.cpp']
    update = source['openvins/ov_msckf/src/update/UpdaterHelper.cpp']
    helper = source['openvins/ov_msckf/src/state/StateHelper.cpp']
    manager = source['openvins/ov_msckf/src/core/VioManager.cpp']
    prop = source['openvins/ov_msckf/src/state/Propagator.cpp']
    config = source['openvins/config/tum_vi/estimator_config.yaml']
    for key, option, variable in [
        ('calib_cam_intrinsics', 'do_calib_camera_intrinsics', 'intrin'),
        ('calib_cam_extrinsics', 'do_calib_camera_pose', 'pose'),
        ('calib_cam_timeoffset', 'do_calib_camera_timeoffset', '_calib_dt_CAMtoIMU'),
    ]:
        require(key + '.yaml_enabled', re.search(r'^' + key + r':\s*true\s*$', config, re.M))
        require(key + '.parser', f'parse_config("{key}", {option})' in opts)
        require(key + '.active_state', '_variables.push_back(' + variable + ')' in
                first_block(state, 'if (_options.' + option + ')'))
    require('supplied_intrinsics_prior_loaded', 'set_value(params.camera_intrinsics.at(i)->get_value())' in manager)
    require('supplied_extrinsics_prior_loaded', 'set_value(params.camera_extrinsics.at(i))' in manager)
    require('supplied_timeoffset_prior_loaded', 'temp_camimu_dt(0) = params.calib_camimu_dt' in manager)
    require('intrinsics_measurement_jacobian', 'map_hx[distortion], 2, distortion->size()) = dz_dzeta' in update)
    require('extrinsics_measurement_jacobian', 'map_hx[calibration], 2, calibration->size()).noalias() += dz_dpfc * dpfc_dcalib' in update)
    require('ekf_updates_active_variables', 'state->_variables.at(i)->update(dx.block(' in helper)
    require('intrinsics_copyback_to_camera_model', '_cam_intrinsics_cameras.at(calib.first)->set_value(calib.second->value())' in helper)
    require('timeoffset_augments_clone', 'dnc_dt.block(0, 0, 3, 1) = last_w' in helper and
            'dnc_dt.block(3, 0, 3, 1) = state->_imu->vel()' in helper)
    require('timeoffset_uses_shifted_camera_target', 'double time1 = timestamp + t_off_new' in prop)
    require('interpolation_consumes_bracketing_imu', 'interpolate_data(imu_data.at(i), imu_data.at(i + 1), time1)' in prop)
    require('default_focal_principal_std_one_pixel', '4, 4) = std::pow(1.0, 2)' in state)
    require('default_timeoffset_std_ten_ms', 'id()) = std::pow(0.01, 2)' in state)
    loader = source['openvins/ov_core/src/utils/opencv_yaml_parse.h']
    require('transform_alias_is_explicitly_inverted', 'node_name_local != node_name' in loader and
            'node_result = ov_core::Inv_se3(tmp)' in loader)
    cmake = source['openvins/ov_msckf/CMakeLists.txt']
    targets = source['openvins/ov_msckf/cmake/ROS1.cmake']
    require('ros_free_native_library_target', 'option(ENABLE_ROS ' in cmake and
            'add_library(ov_msckf_lib SHARED' in targets)
    dynamic = source['openvins/ov_init/src/dynamic/DynamicInitializer.cpp']
    require('dynamic_calibration_copyback_is_todo', 'TODO: append our calibration states too' in dynamic)
    require('dynamic_rotation_excitation_guard', 'theta_inI_norm < params.init_dyn_min_deg' in dynamic)
    require('dynamic_solver_convergence_guard', 'summary.termination_type != ceres::CONVERGENCE' in dynamic)
    require('dynamic_covariance_failure_guard', 'covariance recovery failed' in dynamic)
    require('dynamic_disabled_in_tumvi_config', re.search(r'^init_dyn_use:\s*false\s*$', config, re.M))
    vins = source['vins-mono/vins_estimator/src/estimator.cpp']
    require('vins_unknown_rotation_initializer', 'CalibrationExRotation(corres, pre_integrations[frame_count]->delta_q' in vins)
    require('vins_timeoffset_residual', 'para_Ex_Pose[0], para_Feature[feature_index], para_Td[0]' in vins)
    basalt = source['basalt/src/vi_estimator/sqrt_keypoint_vio.cpp']
    require('basalt_supplied_calibration', 'calib = calib_.cast<Scalar>()' in basalt)
    require('basalt_camera_timeoffset_disabled_here', '// curr_frame->t_ns += calib.cam_time_offset_ns' in basalt)
    return findings


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--cache', required=True, type=Path)
    parser.add_argument('--fetch', action='store_true')
    parser.add_argument('--output', type=Path)
    args = parser.parse_args()
    pins = json.loads((HERE/'source-pins.json').read_text())
    source, total = {}, 0
    for group, files in pins['sources'].items():
        for row in files:
            name = group + '/' + row['path']
            path = args.cache/name
            if args.fetch and not path.exists():
                with urllib.request.urlopen(row['url'], timeout=25) as response:
                    data = response.read(MAX_FILE_BYTES+1)
                if len(data) > MAX_FILE_BYTES:
                    raise ValueError('Individual source byte cap')
                path.parent.mkdir(parents=True, exist_ok=True)
                path.write_bytes(data)
            data = path.read_bytes()
            total += len(data)
            if total > MAX_TOTAL_BYTES or len(data) > MAX_FILE_BYTES:
                raise ValueError('Source byte cap')
            if len(data) != row['bytes'] or digest(data) != row['sha256']:
                raise ValueError('Pinned source identity mismatch: ' + name)
            source[name] = data.decode('utf-8')
    findings = inspect(source)
    # Prove checks fail if actual parameter plumbing disappears, not merely that
    # these option names appear somewhere in unrelated source comments.
    mutations = [
        ('openvins/ov_msckf/src/state/State.cpp', '_variables.push_back(intrin)', '_variables.push_back(other)'),
        ('openvins/ov_msckf/src/core/VioManager.cpp', 'set_value(params.camera_intrinsics.at(i)->get_value())', 'set_value(other)'),
        ('openvins/ov_msckf/src/update/UpdaterHelper.cpp', 'map_hx[distortion], 2, distortion->size()) = dz_dzeta', 'missing_jacobian'),
        ('openvins/ov_msckf/src/state/StateHelper.cpp', '_cam_intrinsics_cameras.at(calib.first)->set_value(calib.second->value())', 'missing_copyback'),
        ('openvins/ov_msckf/src/state/Propagator.cpp', 'double time1 = timestamp + t_off_new', 'double time1 = timestamp'),
    ]
    rejected = 0
    for path, before, after in mutations:
        changed = dict(source)
        assert before in changed[path]
        changed[path] = changed[path].replace(before, after)
        try:
            inspect(changed)
        except ValueError:
            rejected += 1
    assert rejected == len(mutations)
    # Camera metadata only: characterize how broad the predeclared guesses are
    # relative to the source's one-pixel prior, without opening sensor/GT rows.
    chain = source['openvins/config/tum_vi/kalibr_imucam_chain.yaml']
    fx = float(re.search(r'intrinsics:\s*\[([^,]+),', chain).group(1))
    width = int(re.search(r'resolution:\s*\[(\d+),', chain).group(1))
    seed_distances = [
        {'fx_over_width': ratio, 'focal_prior_distance_in_one_pixel_sigmas': abs(width*ratio-fx)}
        for ratio in [0.25, 0.5, 1.0]
    ]
    outcome = {'scope':'Pinned source-text path assertions only; no C++ compile, estimator/data replay or physical qualification',
               'sources_verified':len(source),'source_bytes':total,'source_checks':len(findings),
               'source_checks_passed':all(findings.values()),'checks':findings,
               'broken_plumbing_controls_rejected':rejected,
               'predeclared_seed_prior_distances_camera0':seed_distances,
               'benchmark_rows_or_results_opened':False,
               'protocol_sha256':digest((HERE/'follow-up-hypothesis.md').read_bytes()),
               'source_pins_sha256':digest((HERE/'source-pins.json').read_bytes()),
               'checker_sha256':digest(Path(__file__).read_bytes())}
    if args.output:
        args.output.write_text(json.dumps(outcome,indent=2,allow_nan=False)+'\n')
    print(json.dumps({k:v for k,v in outcome.items() if k != 'checks'}))

if __name__ == '__main__':
    main()
