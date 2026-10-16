# Original packaged glog imported-target diagnostic, before next native retry

Parent authorized this small no-sensor CMake diagnostic after the fourth generate
failure. CeresConfig.cmake replaces CMAKE_MODULE_PATH at line137 before glog's
find_dependency(Unwind), so the caller path alone is insufficient. Hypothesis:
preimport original glog0.6 with its actual relocated FindUnwind module before
Ceres, retaining real glog/gflags/Unwind targets, permits Ceres's real imported
library target to generate. No alias/fake target, FOUND override, version bypass,
packaged numerical/source edit or data access. If this hypothesis fails, retain
its failure; do not launch another blind full configure.

One fresh CMake configure only; actual existing C++ compiler identification/ABI
probes allowed, no target build or estimator. Inclusive20s whole diagnostic wall,
2s reserved for cleanup/hashes,1MiB parent pipe limit,16MiB output limit. Actual
whole wall counts against the existing cumulative900s native budget, all failures
included; no fresh budget. Pre/post hashes pin CMake/native tools, original
config/modules/target files and referenced real libraries/headers. Target paths
must match pinned glog0.6.0, unwind1.8.1 and Ceres2.2 real libraries before pass.
This is host dependency-discovery evidence, not parser, estimator, native-phone or
physical calibration evidence. No public sensor/index/image/reference access.

## Pre-retry diagnostic assertion correction

The first actual diagnostic18e6c9f5... found genuine glog/Unwind targets and Ceres,
but failed its Ceres path check because it queried IMPORTED_LOCATION_RELEASE.
The original signed CeresTargets-none.cmake exports IMPORTED_LOCATION_NONE,
whereas glog exports RELEASE. Correct only this source-evidenced property key,
retain the failure and original pin set, then allow one second identical bounded
diagnostic under the original cumulative900s budget. No dependency/source/target
creation changes or parameter changes. The first diagnostic3.092s is charged.
