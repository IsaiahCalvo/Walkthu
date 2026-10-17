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
bool copyCurrentWitness(const void* owner,uint64_t generation,Binding& binding,Frame& destination,Ledger& ledger,bool& broken,Fault& firstFault) {
  std::lock_guard<std::mutex> lock(mutex);
  if(!active||active->binding().owner!=owner||active->binding().sourceGeneration!=generation)return false;
  if(callbackFaults.load()&&!active->broken())active->fault();
  binding=active->binding();destination=active->frame();ledger=active->ledger();broken=active->broken();firstFault=active->firstFault();return true;
}
bool drainCompletedWitness(const void* owner,uint64_t generation,uint64_t expectedSequence,
    Binding& binding,Frame& destination,Ledger& ledger,bool& broken,Fault& firstFault) {
  std::lock_guard<std::mutex> lock(mutex);
  if(!active||active->binding().owner!=owner||active->binding().sourceGeneration!=generation)return false;
  if(callbackFaults.load()&&!active->broken())active->fault();
  const bool drained=active->drainCompleted(expectedSequence,destination);
  binding=active->binding();ledger=active->ledger();broken=active->broken();firstFault=active->firstFault();
  return drained;
}
bool faultActualWitness(const void* owner,uint64_t generation,Fault fault) noexcept {
  try {
    std::lock_guard<std::mutex> lock(mutex);
    if(!active||active->binding().owner!=owner||active->binding().sourceGeneration!=generation)return false;
    active->fault(fault);return true;
  }catch(...){increment(callbackFaults);return false;}
}
bool retireActualWitness(const void* owner,uint64_t generation) {
  std::lock_guard<std::mutex> lock(mutex);
  if(!active||active->binding().owner!=owner||active->binding().sourceGeneration!=generation)return false;
  return active->retire(); // Keep the bounded final frame/ledger until this module is destroyed.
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
