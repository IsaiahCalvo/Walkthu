// SPDX-License-Identifier: MIT
#include "bridge.h"
#include <atomic>
#include <memory>
#include <mutex>
namespace {
std::mutex mutex;
std::unique_ptr<walkthu_retirement::Collector> active;
bool boundOnce=false;
std::atomic<uint64_t> unbound{0}, callbackFaults{0};
void increment(std::atomic<uint64_t>& counter) noexcept {
  auto value=counter.load();
  while(value!=std::numeric_limits<uint64_t>::max()&&!counter.compare_exchange_weak(value,value+1)){}
}
}
namespace walkthu_retirement {
bool bindActualWitness(const Binding& binding) {
  std::lock_guard<std::mutex> lock(mutex);
  if(active||boundOnce||unbound.load()||callbackFaults.load()||!valid(binding))return false;
  active=std::make_unique<Collector>(binding);boundOnce=true;return true;
}
bool copyCurrentWitness(const void* owner,uint64_t generation,Binding& binding,Frame& destination,bool& broken,Fault& firstFault) {
  std::lock_guard<std::mutex> lock(mutex);
  if(!active||active->binding().owner!=owner||active->binding().sourceGeneration!=generation)return false;
  if(callbackFaults.load())active->fault();
  binding=active->binding();destination=active->frame();broken=active->broken();firstFault=active->firstFault();return true;
}
bool retireActualWitness(const void* owner,uint64_t generation) {
  std::lock_guard<std::mutex> lock(mutex);
  if(!active||active->binding().owner!=owner||active->binding().sourceGeneration!=generation)return false;
  active->retire();active.reset();return true;
}
uint64_t unboundCallbackCount() noexcept {return unbound.load();}
}
extern "C" void walkthu_basalt_retirement_witness_v1(
    const walkthu_retirement::Observation* observation) noexcept {
  try {
    std::lock_guard<std::mutex> lock(mutex);
    if(!active){increment(unbound);return;}
    if(!observation){active->fault();return;}
    active->observe(*observation);
  }catch(...){increment(callbackFaults);}
}
