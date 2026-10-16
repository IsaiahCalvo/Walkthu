// Original Walkthu no-throw metadata sink. Scoped MIT.
#define WALKTHU_OBSERVER_IMPLEMENTATION
#include "observer_abi.h"
#include "bridge.h"
#include <atomic>
namespace walkthu_observer {
namespace { std::atomic<uint64_t> faults{0}; }
Collector& collector() { static Collector value; return value; }
uint64_t callbackFaults() { return faults.load(std::memory_order_relaxed); }
template<class Function> void guarded(Function function) noexcept {
  try { function(); }
  catch (...) { faults.fetch_add(1, std::memory_order_relaxed); }
}
}
extern "C" void walkthu_basalt_support_raw_imu_v1(const void* owner, int64_t source) noexcept {
  walkthu_observer::guarded([&]{ walkthu_observer::collector().raw(owner, source); });
}
extern "C" void walkthu_basalt_support_emit_v1(const void* owner, int64_t target) noexcept {
  walkthu_observer::guarded([&]{ walkthu_observer::collector().emit(owner, target, walkthu_observer::callbackFaults()); });
}
extern "C" void walkthu_basalt_support_graph_v1(
    const void* owner, int64_t target, int32_t phase,
    const uint32_t* cameras, const uint32_t* ids, const int64_t* hosts,
    const uint32_t* host_cameras, size_t kept, uint64_t source,
    uint64_t associated, uint64_t invalid, uint64_t dropped,
    uint64_t active_landmarks, int64_t active_observations) noexcept {
  walkthu_observer::guarded([&]{ walkthu_observer::collector().graph(
    owner, target, phase, cameras, ids, hosts, host_cameras, kept, source,
    associated, invalid, dropped, active_landmarks, active_observations); });
}
extern "C" void walkthu_basalt_support_optimizer_begin_v1(
    const void* owner, int64_t target, int32_t attempted, uint64_t states) noexcept {
  walkthu_observer::guarded([&]{ walkthu_observer::collector().begin(owner, target, attempted, states); });
}
extern "C" void walkthu_basalt_support_linearization_v1(
    const void* owner, int64_t target, int32_t iteration,
    int32_t numerically_valid, double error) noexcept {
  walkthu_observer::guarded([&]{ walkthu_observer::collector().linearization(
    owner, target, iteration, numerically_valid, error); });
}
extern "C" void walkthu_basalt_support_optimizer_finish_v1(
    const void* owner, int64_t target, int32_t converged, int32_t terminated,
    int32_t iterations, int32_t rejected, const char* reason, size_t bytes) noexcept {
  walkthu_observer::guarded([&]{ walkthu_observer::collector().finish(
    owner, target, converged, terminated, iterations, rejected, reason, bytes); });
}
