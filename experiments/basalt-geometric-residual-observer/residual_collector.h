// MIT. Bounded diagnostic state only; never a solver/support/health gate.
#pragma once
#include "residual_abi.h"
#include <algorithm>
#include <array>
#include <cmath>
#include <cstdint>
#include <limits>
#include <map>
#include <mutex>
#include <set>
#include <vector>

namespace walkthu_geometric {
constexpr size_t key_cap=4096, frame_cap=16, owner_cap=4;
constexpr std::array<double,9> bin_edges_px{{.5,1,2,4,8,16,32,64,128}};
struct Moments {
  uint64_t count=0, at_or_below_huber_transition=0, squared_error_overflows=0;
  std::array<uint64_t,10> bins{};
  double sse_px2=0, maximum_px=0;
  bool sse_complete=true;
  void add(double norm,double huber) {
    ++count; maximum_px=std::max(maximum_px,norm);
    if (std::isfinite(huber) && huber>0 && norm<=huber) ++at_or_below_huber_transition;
    size_t bin=0; while(bin<bin_edges_px.size() && norm>bin_edges_px[bin]) ++bin;
    ++bins[bin];
    const double squared=norm*norm;
    if (!std::isfinite(squared) || squared>std::numeric_limits<double>::max()-sse_px2) {
      ++squared_error_overflows; sse_complete=false;
    } else if (sse_complete) sse_px2+=squared;
  }
};
struct Phase {
  bool present=false, contract_valid=true;
  WalkthuResidualPhaseV1 header{};
  std::vector<WalkthuResidualKeyV1> keys;
  std::array<uint64_t,10> status_counts{};
  uint64_t associated=0, stored=0;
  Moments all, host_self, older_host, other_camera_same_time;
  bool complete() const {
    return present && contract_valid && header.helper_flags==0 && header.dropped_keys==0 &&
      all.sse_complete && host_self.sse_complete && older_host.sse_complete && other_camera_same_time.sse_complete;
  }
};
inline Phase copy_phase(int64_t target,const WalkthuResidualPhaseV1* h,
                        const WalkthuResidualKeyV1* keys,size_t count) {
  Phase p; p.present=true;
  if (!h || count>key_cap || (count && !keys)) { p.contract_valid=false; return p; }
  p.header=*h;
  if (h->abi_version!=1 || h->camera_count>8 || h->source_keys<count ||
      h->source_keys-count!=h->dropped_keys || (h->helper_flags & ~15u)) p.contract_valid=false;
  if (!std::isfinite(h->huber_transition_px) || h->huber_transition_px<=0 ||
      !std::isfinite(h->observation_stddev_px) || h->observation_stddev_px<=0) p.contract_valid=false;
  std::set<std::pair<uint32_t,uint32_t>> seen;
  p.keys.reserve(count);
  for(size_t i=0;i<count;++i) {
    const auto& k=keys[i];
    if (k.status>WALKTHU_NONFINITE_STATE || k.camera>=h->camera_count ||
        k.id_known>1 || k.associated>1 || k.stored_current>1 || k.host_known>1 || k.host_kind>3 || !std::isfinite(k.norm_px) ||
        (k.id_known && (k.id>INT32_MAX || !seen.insert({k.camera,k.id}).second)) ||
        (k.associated && !k.id_known) || (k.stored_current && !k.associated) ||
        (k.host_known && (!k.associated || k.host_source_ns<0 || k.host_source_ns>target)) ||
        (!k.host_known && k.host_kind) ||
        (k.host_kind==1 && (k.host_source_ns!=target || k.host_camera!=k.camera)) ||
        (k.host_kind==2 && k.host_source_ns>=target) ||
        (k.host_kind==3 && (k.host_source_ns!=target || k.host_camera==k.camera))) {
      p.contract_valid=false; continue;
    }
    if ((k.status==WALKTHU_INVALID_KEY) != !k.id_known ||
        (k.status==WALKTHU_UNASSOCIATED && (k.associated || k.stored_current || k.host_known)) ||
        (k.status==WALKTHU_INVALID_HOST && (!k.associated || k.host_known)) ||
        ((k.status==WALKTHU_MISSING_STATE || k.status==WALKTHU_NONFINITE_STATE) && (!k.stored_current || !k.host_known)) ||
        (k.status>=WALKTHU_INVALID_CALIBRATION && k.status<=WALKTHU_FINITE_RESIDUAL && !k.stored_current) ||
        (k.status==WALKTHU_STORED_CURRENT_ABSENT && (!k.associated || k.stored_current))) p.contract_valid=false;
    ++p.status_counts[k.status]; p.associated+=k.associated; p.stored+=k.stored_current;
    p.keys.push_back(k);
    if(k.status==WALKTHU_FINITE_RESIDUAL) {
      if (!k.host_known || !k.host_kind || !k.stored_current || !k.calibrated_width || !k.calibrated_height ||
          !std::isfinite(k.norm_px) || k.norm_px<0) { p.contract_valid=false; continue; }
      p.all.add(k.norm_px,h->huber_transition_px);
      if(k.host_kind==1) p.host_self.add(k.norm_px,h->huber_transition_px);
      else if(k.host_kind==2) p.older_host.add(k.norm_px,h->huber_transition_px);
      else p.other_camera_same_time.add(k.norm_px,h->huber_transition_px);
    }
  }
  if(p.keys.size()!=count) p.contract_valid=false;
  return p;
}
struct Snapshot {
  bool registered=false, lifecycle_valid=true;
  uint64_t local_epoch=0, dropped_frames=0;
  int64_t target_ns=-1;
  Phase pre,post;
};
struct Owner {
  uint64_t epoch=0, dropped=0;
  bool valid=true;
  int64_t last_taken=-1;
  std::map<int64_t,Snapshot> frames;
};
class Collector {
 public:
  bool start(const void* engine) {
    std::lock_guard<std::mutex> guard(mutex_);
    auto previous=owners_.find(engine);
    if(previous!=owners_.end()) { previous->second.valid=false; return false; }
    if(!engine || owners_.size()==owner_cap || next_epoch_==UINT64_MAX) return false;
    Owner o; o.epoch=++next_epoch_; owners_.emplace(engine,std::move(o)); return true;
  }
  // Caller must join/drain before destruction; queued metadata is never silently
  // discarded to make an engine address available for a new world.
  bool retire(const void* engine) {
    std::lock_guard<std::mutex> guard(mutex_);
    auto found=owners_.find(engine);
    if(found==owners_.end() || !found->second.frames.empty()) return false;
    owners_.erase(found); return true;
  }
  void capture(const void* engine,int64_t target,uint32_t phase,
               const WalkthuResidualPhaseV1* h,const WalkthuResidualKeyV1* keys,size_t count) {
    std::lock_guard<std::mutex> guard(mutex_);
    auto found=owners_.find(engine);
    if(found==owners_.end()) { ++unregistered_callbacks_; return; }
    auto& o=found->second;
    if(!o.valid) return; // Never populate a failed/address-reused registration.
    if(target<0 || target<=o.last_taken || phase>1) { o.valid=false; return; }
    auto f=o.frames.find(target);
    if(f==o.frames.end()) {
      if(o.frames.size()==frame_cap) { ++o.dropped; o.valid=false; return; }
      f=o.frames.try_emplace(target).first;
      f->second.registered=true; f->second.local_epoch=o.epoch; f->second.target_ns=target;
    }
    auto& frame=f->second;
    if((phase==0 && (frame.pre.present || frame.post.present)) ||
       (phase==1 && (!frame.pre.present || frame.post.present))) frame.lifecycle_valid=false;
    auto& destination=phase==0 ? frame.pre : frame.post;
    if(destination.present) return; // Preserve first immutable phase; flag duplicate.
    destination=copy_phase(target,h,keys,count);
  }
  Snapshot take(const void* engine,int64_t target) {
    std::lock_guard<std::mutex> guard(mutex_);
    Snapshot result; result.target_ns=target;
    auto found=owners_.find(engine);
    if(found==owners_.end()) { result.lifecycle_valid=false; return result; }
    auto& o=found->second;
    result.registered=true; result.local_epoch=o.epoch; result.dropped_frames=o.dropped;
    auto f=o.frames.find(target);
    if(!o.valid) {
      // A reused address is not proof that old phases belong to this engine.
      // Drain this slot without exporting stale rows under a new sealed scope.
      if(f!=o.frames.end()) o.frames.erase(f);
      result.registered=false; result.lifecycle_valid=false;
      if(target>o.last_taken) o.last_taken=target;
      return result;
    }
    if(f==o.frames.end() || target<=o.last_taken) {
      if(target>o.last_taken) o.last_taken=target;
      result.lifecycle_valid=false; return result;
    }
    result=std::move(f->second); o.frames.erase(f); o.last_taken=target;
    result.lifecycle_valid=result.lifecycle_valid && o.valid;
    result.dropped_frames=o.dropped; return result;
  }
  uint64_t unregistered_callbacks() const {
    std::lock_guard<std::mutex> guard(mutex_); return unregistered_callbacks_;
  }
 private:
  mutable std::mutex mutex_;
  uint64_t next_epoch_=0,unregistered_callbacks_=0;
  std::map<const void*,Owner> owners_;
};
Collector& collector();
uint64_t callback_faults();
void record_fault() noexcept;
} // namespace walkthu_geometric
