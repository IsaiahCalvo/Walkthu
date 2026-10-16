"""Exact source-only overlay for a future separate build; never edits old source."""
import argparse
import hashlib
import json
from pathlib import Path
import time

HERE = Path(__file__).resolve().parent
TARGETS = ("ov_msckf/src/update/UpdaterMSCKF.cpp", "ov_msckf/cmake/ROS1.cmake",
           "ov_msckf/walkthu_calibration_driver.cpp")
REPLACEMENTS = {
    TARGETS[0]: (
        ('#include "UpdaterMSCKF.h"', '#include "UpdaterMSCKF.h"\n#include "walkthu_innovation_observer.h"'),
        ('  // Return if no features\n', '  walkthu_innovation::Update diagnostic(state, feature_vec.size());\n\n  // Return if no features\n'),
        ('    if (ct_meas < 2) {', '    if (ct_meas < 2) {\n      diagnostic.short_track();'),
        ('    if (!success_tri || !success_refine) {', '    if (!success_tri || !success_refine) {\n      diagnostic.triangulation_failure();'),
        ('    // Check if we should delete or not\n',
         '    diagnostic.gate(chi2, res.rows(), _options.chi2_multipler * chi2_check,\n'
         '                    chi2 > _options.chi2_multipler * chi2_check, S.allFinite() && H_x.allFinite() && res.allFinite());\n\n'
         '    // Check if we should delete or not\n'),
        ('  // Our noise is isotropic, so make it here after our compression\n',
         '  diagnostic.system(Hx_big, _options.sigma_pix_sq, Hx_order_big);\n\n'
         '  // Our noise is isotropic, so make it here after our compression\n'),
    ),
    TARGETS[1]: (('        src/update/UpdaterMSCKF.cpp\n',
                  '        src/update/UpdaterMSCKF.cpp\n        src/update/walkthu_innovation_observer.cpp\n'),),
    TARGETS[2]: (
        ('#include "utils/walkthu_imu_observer.h"', '#include "utils/walkthu_imu_observer.h"\n#include "update/walkthu_innovation_observer.h"'),
        ('    std::int64_t epoch = integer(argv[5]);', '    walkthu_innovation::start();\n    std::int64_t epoch = integer(argv[5]);'),
        ('    ObservedManager manager(params);',
         '    ObservedManager manager(params);\n    walkthu_innovation::register_engine(manager.get_state());'),
        ('      cv::Mat original = cv::imread(camera.path, cv::IMREAD_UNCHANGED);',
         '      walkthu_innovation::begin_camera(query, camera.ns, imus[next_imu - 1].ns);\n'
         '      cv::Mat original = cv::imread(camera.path, cv::IMREAD_UNCHANGED);'),
        ('      manager.feed_measurement_camera(packet);',
         '      manager.feed_measurement_camera(packet);\n      walkthu_innovation::end_camera();'),
        ('    }\n    return 0;\n  } catch (const std::exception &) {',
         '    }\n    walkthu_innovation::finish();\n    return 0;\n  } catch (const std::exception &) {'),
    ),
}


def patched_sources(sources):
    if set(sources) != set(TARGETS):
        raise ValueError("Exact three original source targets are required")
    result = {}
    for name in TARGETS:
        body = sources[name]
        for original, replacement in REPLACEMENTS[name]:
            if body.count(original) != 1:
                raise ValueError("Exact original source anchor missing or repeated")
            body = body.replace(original, replacement, 1)
        result[name] = body
    return result


def prepare_overlay(source, output):
    started = time.monotonic()
    freeze = json.loads((HERE / "source-freeze.json").read_text())
    for name, expected in freeze["owned_files"].items():
        if hashlib.sha256((HERE / name).read_bytes()).hexdigest() != expected:
            raise ValueError("Reviewed diagnostic source changed")
    pins = json.loads((HERE / "source-pins.json").read_text())
    source, output = Path(source).resolve(), Path(output).resolve()
    allowed = Path("/workspace/scratch/openvins-innovation-external")
    if source != Path(pins["source_root"]) or output.parent != allowed or not output.name.startswith("overlay-") or output.exists():
        raise ValueError("Fresh separate source-only overlay path required")
    originals = {}
    for name, expected in pins["primary_source_files"].items():
        path = source / name
        if path.is_symlink() or not path.is_file() or path.stat().st_size > 1024**2:
            raise ValueError("Original bounded source file unavailable")
        data = path.read_bytes()
        if hashlib.sha256(data).hexdigest() != expected:
            raise ValueError("Frozen original source changed")
        originals[name] = data.decode()
    modified = patched_sources(originals)
    output.mkdir()
    for name, text in modified.items():
        target = output / name; target.parent.mkdir(parents=True, exist_ok=True); target.write_text(text)
    for name in ("walkthu_innovation_observer.h", "walkthu_innovation_observer.cpp", "capture_ownership.h"):
        (output / "ov_msckf/src/update" / name).write_bytes((HERE / name).read_bytes())
    receipt = {"status": "source-overlay-only", "source_root": str(source), "overlay": str(output),
               "primary_source_files": pins["primary_source_files"], "wall_s": time.monotonic() - started,
               "compiler_or_data_execution": False, "complete_build_tree": False,
               "notice": "Apply this overlay only to a future separately admitted full source copy; no old source/config/build target changed"}
    (output / "overlay-receipt.json").write_text(json.dumps(receipt, indent=2) + "\n")
    return receipt


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--source", type=Path, required=True)
    parser.add_argument("--output", type=Path, required=True)
    args = parser.parse_args()
    print(json.dumps(prepare_overlay(args.source, args.output)))


if __name__ == "__main__":
    main()
