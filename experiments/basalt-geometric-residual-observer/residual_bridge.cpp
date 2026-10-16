// MIT. Sink has no authority to change the original support/optimizer state.
#define WALKTHU_RESIDUAL_IMPLEMENTATION
#include "residual_abi.h"
#include "residual_collector.h"
#include <atomic>
namespace walkthu_geometric {
namespace { std::atomic<uint64_t> faults{0}; }
Collector& collector() { static Collector value; return value; }
uint64_t callback_faults() { return faults.load(std::memory_order_relaxed); }
void record_fault() noexcept { faults.fetch_add(1,std::memory_order_relaxed); }
}
extern "C" void walkthu_basalt_current_reprojection_v1(
    const void* owner,int64_t target,uint32_t phase,const WalkthuResidualPhaseV1* header,
    const WalkthuResidualKeyV1* keys,size_t count) noexcept {
  try { walkthu_geometric::collector().capture(owner,target,phase,header,keys,count); }
  catch(...) { walkthu_geometric::record_fault(); }
}
