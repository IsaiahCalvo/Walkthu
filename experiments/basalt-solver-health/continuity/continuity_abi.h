// Original Walkthu code. MIT; see ../LICENSE.
#pragma once
#include <cstddef>
#include <cstdint>
// owner is the actual estimator address, never a caller-supplied packet identity.
// events: 1 initialize, 2 world established, 3 frame begin, 4 backup snapshot,
// 5 accepted trial, 6 rejected trial restored, 7 frame end.
extern "C" void walkthu_basalt_continuity_v1(
    const void* owner, uint64_t source_generation, int64_t target, int32_t event, int32_t iteration,
    bool complete, bool equal, size_t snapshot_bytes) __attribute__((weak));
