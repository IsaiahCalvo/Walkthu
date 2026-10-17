This orchestration/derivation is MIT. The exact reused source and unchanged
notices remain in `experiments/native-basalt-jni/frontend-witness-v2/LICENSE`
and `THIRD-PARTY-NOTICES.md`, pinned by the prospective source plan.

Basalt/basalt-headers retain BSD-3-Clause; Eigen retains MPL-2.0 and individual
notices; Sophus/fmt/nlohmann-json/magic_enum retain MIT; cereal retains
BSD-3-Clause; scalar FAST retains its original BSD-style provenance. The
serial compatibility shim is unchanged. NDK/Clang/libc++ keep LLVM/Android
notices. No stock TBB/full OpenCV/GPL optimizer or proprietary service is added.

No upstream archives, SDK, shared library, object files or models are vendored
here. A future ARM distribution must reconcile the actual ARM object/header/link
closure with existing notices, package the exact selected ARM libc++ runtime and
meet Eigen source obligations. The prior x86 notice audit is source lineage,
not a completed independent ARM distribution/license closure review.
