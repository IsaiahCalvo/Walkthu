// Original Walkthu metadata ABI. Scoped MIT; upstream algorithm keeps BSD3.
#pragma once
#include <stddef.h>
#include <stdint.h>

// Weak synchronous callbacks; buffers/messages are borrowed only until return.
// Consumer must not throw, mutate source data, retain pointers, or infer health.
// owner is an in-process namespace key, never a serialized capture identity.
#ifdef WALKTHU_OBSERVER_IMPLEMENTATION
#define WALKTHU_OBSERVER_WEAK
#else
#define WALKTHU_OBSERVER_WEAK __attribute__((weak))
#endif
#ifdef __cplusplus
extern "C" {
#define WALKTHU_OBSERVER_NOEXCEPT noexcept
#else
#define WALKTHU_OBSERVER_NOEXCEPT
#endif

void walkthu_basalt_support_raw_imu_v1(const void* owner, int64_t raw_source_ns)
    WALKTHU_OBSERVER_NOEXCEPT WALKTHU_OBSERVER_WEAK;
void walkthu_basalt_support_emit_v1(const void* owner, int64_t target_ns)
    WALKTHU_OBSERVER_NOEXCEPT WALKTHU_OBSERVER_WEAK;

// phase0: registered existing observations, before triangulation/optimization.
// phase1: after optimize+marginalize. Keys are camera+internal-lmdb-ID; stereo
// duplicates remain explicit, never mislabeled unique physical landmarks.
// All source/host times are raw source ns in the caller's explicit epoch.
void walkthu_basalt_support_graph_v1(
    const void* owner, int64_t target_ns, int32_t phase,
    const uint32_t* observation_camera, const uint32_t* internal_landmark_id,
    const int64_t* host_source_ns, const uint32_t* host_camera,
    size_t retained_keys, uint64_t source_observation_keys,
    uint64_t associated_observation_keys, uint64_t invalid_keys,
    uint64_t dropped_associated_keys, uint64_t active_landmarks,
    int64_t active_observations) WALKTHU_OBSERVER_NOEXCEPT WALKTHU_OBSERVER_WEAK;

// An attempted=false begin is warmup-skipped, not optimization success.
// Finish's converged=true/terminated=true is normal source convergence;
// terminated alone must not be interpreted as healthy or failed.
void walkthu_basalt_support_optimizer_begin_v1(
    const void* owner, int64_t target_ns, int32_t attempted,
    uint64_t active_states) WALKTHU_OBSERVER_NOEXCEPT WALKTHU_OBSERVER_WEAK;
void walkthu_basalt_support_linearization_v1(
    const void* owner, int64_t target_ns, int32_t iteration,
    int32_t numerically_valid, double linearization_error)
    WALKTHU_OBSERVER_NOEXCEPT WALKTHU_OBSERVER_WEAK;
void walkthu_basalt_support_optimizer_finish_v1(
    const void* owner, int64_t target_ns, int32_t converged,
    int32_t terminated, int32_t iterations, int32_t rejected_iterations,
    const char* reason, size_t reason_bytes)
    WALKTHU_OBSERVER_NOEXCEPT WALKTHU_OBSERVER_WEAK;

#ifdef __cplusplus
}
#endif
#undef WALKTHU_OBSERVER_NOEXCEPT

#undef WALKTHU_OBSERVER_WEAK
