// Walkthu additions: MIT. Basalt numerical implementation remains BSD-3-Clause.
#pragma once
#include <stddef.h>
#include <stdint.h>

#ifdef __cplusplus
extern "C" {
#define WALKTHU_RESIDUAL_NOEXCEPT noexcept
#else
#define WALKTHU_RESIDUAL_NOEXCEPT
#endif
#ifdef WALKTHU_RESIDUAL_IMPLEMENTATION
#define WALKTHU_RESIDUAL_WEAK
#else
#define WALKTHU_RESIDUAL_WEAK __attribute__((weak))
#endif

enum WalkthuResidualStatusV1 {
  WALKTHU_UNASSOCIATED = 0, WALKTHU_STORED_CURRENT_ABSENT = 1,
  WALKTHU_MISSING_STATE = 2, WALKTHU_INVALID_KEY = 3,
  WALKTHU_INVALID_CALIBRATION = 4, WALKTHU_INVALID_PROJECTION = 5,
  WALKTHU_NONFINITE_RESIDUAL = 6, WALKTHU_FINITE_RESIDUAL = 7,
  WALKTHU_INVALID_HOST = 8, WALKTHU_NONFINITE_STATE = 9
};
struct WalkthuResidualKeyV1 {
  uint32_t camera, id, id_known, status;
  uint32_t associated, stored_current, host_known, host_camera;
  int64_t host_source_ns;
  uint32_t calibrated_width, calibrated_height;
  // 0 unknown; 1 identical TimeCamId; 2 older host; 3 other camera/same time.
  uint32_t host_kind;
  // Only meaningful for FINITE_RESIDUAL. No pixel coordinates/pose/Jacobians.
  double norm_px;
};
struct WalkthuResidualPhaseV1 {
  uint32_t abi_version, helper_flags, camera_count;
  uint64_t source_keys, dropped_keys;
  double huber_transition_px, observation_stddev_px;
};

// PRE=0 after existing observations were registered, before triangulation;
// POST=1 after optimize_and_marg, immediately before existing queue emission.
// Synchronous borrowed buffers. Sink MUST NOT throw, retain pointers or mutate
// estimator state. owner is a registered engine address, never exported itself.
void walkthu_basalt_current_reprojection_v1(
    const void* owner, int64_t target_ns, uint32_t phase,
    const struct WalkthuResidualPhaseV1* header,
    const struct WalkthuResidualKeyV1* keys, size_t retained)
    WALKTHU_RESIDUAL_NOEXCEPT WALKTHU_RESIDUAL_WEAK;

#ifdef __cplusplus
}
#endif
#undef WALKTHU_RESIDUAL_NOEXCEPT
#undef WALKTHU_RESIDUAL_WEAK
