// Original Walkthu bounded diagnostic collector. Scoped MIT.
#pragma once
#include <nlohmann/json.hpp>
#include <algorithm>
#include <chrono>
#include <cmath>
#include <cstdint>
#include <deque>
#include <stdexcept>
#include <map>
#include <mutex>
#include <set>
#include <string>
#include <vector>

namespace walkthu_observer {
using Json = nlohmann::json;
inline int64_t steadyNs() {
  return std::chrono::duration_cast<std::chrono::nanoseconds>(
      std::chrono::steady_clock::now().time_since_epoch()).count();
}
struct Frame {
  Json graph[2] = {nullptr, nullptr};
  Json optimizer_begin = nullptr, optimizer_finish = nullptr;
  Json linearizations = Json::array();
  int64_t consumed = -1, emission = -1, max_gap = -1;
  uint64_t duplicate_events = 0, dropped_events = 0;
  bool emitted = false, invalid = false, attempted = false, revision_known = true;
  int order = 0;
  int32_t last_linearization_iteration = -1;
  uint64_t linearization_order_failures = 0, callback_faults_before_emit = 0;
  uint64_t emission_revision = 0;
  std::deque<Json> sealed;
};
struct Owner {
  uint64_t local_epoch = 0;
  int64_t consumed = -1, max_gap = 0, last_emitted = -1;
  uint64_t invalid_raw = 0, dropped_frames = 0;
  std::map<int64_t, Frame> frames;
};
class Collector {
 public:
  // Caller must drain/join the old estimator before retire/reusing its address.
  bool start(const void* instance) {
    std::lock_guard<std::mutex> lock(mutex_);
    if (!instance || owners_.count(instance) || owners_.size() >= 4 || next_epoch_ == UINT64_MAX) return false;
    Owner owner; owner.local_epoch = ++next_epoch_;
    owners_.emplace(instance, std::move(owner));
    return true;
  }
  bool retire(const void* instance) {
    std::lock_guard<std::mutex> lock(mutex_);
    auto found = owners_.find(instance);
    if (found == owners_.end() || !found->second.frames.empty()) return false;
    owners_.erase(found); return true;
  }
  void raw(const void* instance, int64_t source) {
    std::lock_guard<std::mutex> lock(mutex_);
    Owner& owner = get(instance);
    if (source < 0 || (owner.consumed >= 0 && source <= owner.consumed)) {
      ++owner.invalid_raw; return;
    }
    if (owner.consumed >= 0)
      owner.max_gap = std::max(owner.max_gap, source - owner.consumed);
    owner.consumed = source;
  }
  void graph(const void* instance, int64_t target, int32_t phase,
             const uint32_t* cameras, const uint32_t* ids,
             const int64_t* hosts, const uint32_t* host_cameras,
             size_t kept, uint64_t source, uint64_t associated,
             uint64_t invalid, uint64_t dropped,
             uint64_t active_landmarks, int64_t active_observations) {
    std::lock_guard<std::mutex> lock(mutex_);
    Owner& owner = get(instance);
    Frame* frame = getFrame(owner, target);
    if (!frame) return;
    if (phase < 0 || phase > 1 || kept > 4096 || associated > source ||
        invalid > source - associated || dropped > associated ||
        associated - dropped != kept || active_observations < 0 ||
        (kept && (!cameras || !ids || !hosts || !host_cameras))) {
      frame->invalid = true; return;
    }
    if (!frame->graph[phase].is_null()) ++frame->duplicate_events;
    if ((phase == 0 && frame->order != 0) ||
        (phase == 1 && !(frame->order == 4 ||
          (frame->order == 2 && !frame->attempted)))) frame->invalid = true;
    frame->order = phase == 0 ? 1 : 5;
    std::set<std::pair<uint32_t, uint32_t>> seen_keys;
    std::set<uint32_t> unique_ids;
    Json keys = Json::array();
    for (size_t index = 0; index < kept; ++index) {
      if (ids[index] > INT32_MAX || hosts[index] < 0 || hosts[index] > target ||
          !seen_keys.insert({cameras[index], ids[index]}).second) {
        frame->invalid = true; continue;
      }
      unique_ids.insert(ids[index]);
      keys.push_back(Json{{"camera", cameras[index]}, {"internal_lmdb_id", ids[index]},
                          {"host_source_ns", hosts[index]}, {"host_camera", host_cameras[index]}});
    }
    if (invalid || dropped) frame->invalid = true;
    frame->graph[phase] = Json{
      {"phase", phase == 0 ? "existing-before-triangulation-and-optimization" : "after-optimize-and-marginalize"},
      {"source_observation_keys", source}, {"associated_observation_keys", associated},
      {"invalid_keys", invalid}, {"dropped_associated_keys", dropped},
      {"source_retained_keys", kept}, {"retained_keys", keys.size()},
      {"collector_rejected_keys", kept - keys.size()}, {"unique_associated_ids", unique_ids.size()},
      {"active_landmarks", active_landmarks}, {"active_observations", active_observations},
      {"observation_keys", std::move(keys)}, {"geometric_inlier_verification", nullptr}};
  }
  void begin(const void* instance, int64_t target, int32_t attempted, uint64_t states) {
    std::lock_guard<std::mutex> lock(mutex_);
    Frame* frame = getFrame(get(instance), target);
    if (!frame) return;
    if (!frame->optimizer_begin.is_null()) ++frame->duplicate_events;
    if (attempted != 0 && attempted != 1) frame->invalid = true;
    if (frame->order != 1) frame->invalid = true;
    frame->order = 2; frame->attempted = attempted == 1;
    frame->optimizer_begin = Json{{"attempted", attempted == 1}, {"active_states", states}};
  }
  void linearization(const void* instance, int64_t target, int32_t iteration,
                     int32_t numerically_valid, double error) {
    std::lock_guard<std::mutex> lock(mutex_);
    Frame* frame = getFrame(get(instance), target);
    if (!frame) return;
    if (!frame->attempted || (frame->order != 2 && frame->order != 3)) frame->invalid = true;
    frame->order = 3;
    if ((frame->last_linearization_iteration < 0 && iteration != 0) ||
        iteration <= frame->last_linearization_iteration) {
      frame->invalid = true; ++frame->linearization_order_failures;
      if (iteration == frame->last_linearization_iteration) ++frame->duplicate_events;
    }
    frame->last_linearization_iteration = std::max(frame->last_linearization_iteration, iteration);
    if (frame->linearizations.size() >= 128) { ++frame->dropped_events; return; }
    if (iteration < 0 || (numerically_valid != 0 && numerically_valid != 1) ||
        !std::isfinite(error)) frame->invalid = true;
    frame->linearizations.push_back(Json{{"iteration", iteration},
      {"numerically_valid", numerically_valid == 1},
      {"linearization_error", std::isfinite(error) ? Json(error) : Json(nullptr)}});
  }
  void finish(const void* instance, int64_t target, int32_t converged, int32_t terminated,
              int32_t iterations, int32_t rejected, const char* reason, size_t bytes) {
    std::lock_guard<std::mutex> lock(mutex_);
    Frame* frame = getFrame(get(instance), target);
    if (!frame) return;
    if (!frame->optimizer_finish.is_null()) ++frame->duplicate_events;
    if (!frame->attempted || frame->order != 3) frame->invalid = true;
    frame->order = 4;
    if (iterations <= frame->last_linearization_iteration) {
      frame->invalid = true; ++frame->linearization_order_failures;
    }
    if (converged == 1 && (terminated != 1 || iterations <= rejected)) frame->invalid = true;
    if ((converged != 0 && converged != 1) || (terminated != 0 && terminated != 1) ||
        iterations < 0 || rejected < 0 || rejected > iterations || bytes > 512 ||
        (bytes && !reason)) frame->invalid = true;
    frame->optimizer_finish = Json{
      {"converged", converged == 1}, {"terminated", terminated == 1},
      {"iterations", iterations}, {"rejected_iterations", rejected},
      {"source_reason", reason ? std::string(reason, std::min<size_t>(bytes, 512)) : ""},
      {"reason_bytes", bytes}, {"reason_truncated", bytes > 512}};
  }
  void emit(const void* instance, int64_t target, uint64_t prior_callback_faults = 0) {
    std::lock_guard<std::mutex> lock(mutex_);
    Owner& owner = get(instance);
    Frame* frame = getFrame(owner, target);
    if (!frame) return;
    if (frame->emitted) ++frame->duplicate_events;
    if (frame->order != 5 || target <= owner.last_emitted) frame->invalid = true;
    frame->order = 6;
    owner.last_emitted = std::max(owner.last_emitted, target);
    frame->consumed = owner.consumed;
    frame->max_gap = owner.max_gap;
    frame->emission = steadyNs();
    frame->emitted = true;
    frame->callback_faults_before_emit = prior_callback_faults;
    Json record = makeSnapshot(owner, *frame, target);
    record["source_emission_revision"] = frame->revision_known ? Json(frame->emission_revision++) : Json(nullptr);
    if (frame->sealed.size() >= 4) { ++frame->dropped_events; return; }
    frame->sealed.push_back(std::move(record));
  }
  Json snapshot(const void* instance, int64_t target) {
    std::lock_guard<std::mutex> lock(mutex_);
    auto owner = owners_.find(instance);
    if (owner == owners_.end()) return unavailable();
    auto frame = owner->second.frames.find(target);
    if (frame == owner->second.frames.end() || frame->second.sealed.empty()) return unavailable();
    return frame->second.sealed.front();
  }
  Json take(const void* instance, int64_t target) {
    std::lock_guard<std::mutex> lock(mutex_);
    auto owner = owners_.find(instance);
    if (owner == owners_.end()) return unavailable();
    auto frame = owner->second.frames.find(target);
    if (frame == owner->second.frames.end() || frame->second.sealed.empty()) return unavailable();
    Json result = std::move(frame->second.sealed.front());
    frame->second.sealed.pop_front();
    if (frame->second.sealed.empty()) owner->second.frames.erase(frame);
    return result;
  }
 private:
  static Json unavailable() { return Json{{"available", false}, {"metadata_complete", false}}; }
  static Json makeSnapshot(const Owner& owner, const Frame& frame, int64_t target) {
    const bool begin = !frame.optimizer_begin.is_null();
    const bool attempted = begin && frame.optimizer_begin.at("attempted").get<bool>();
    const bool finish = !frame.optimizer_finish.is_null();
    const bool optimizer_complete = begin && (attempted ? finish && !frame.linearizations.empty() : !finish && frame.linearizations.empty());
    const bool complete = frame.emitted && frame.consumed >= target && frame.emission >= 0 &&
      !frame.graph[0].is_null() && !frame.graph[1].is_null() && optimizer_complete &&
      !frame.invalid && !frame.duplicate_events && !frame.dropped_events &&
      !owner.invalid_raw && !owner.dropped_frames && !frame.callback_faults_before_emit;
    return Json{{"abi_version", 1}, {"available", true}, {"metadata_complete", complete},
      {"local_instance_epoch", owner.local_epoch}, {"target_ns", target},
      {"consumed_raw_imu_ns", frame.consumed}, {"maximum_consumed_raw_gap_ns", frame.max_gap},
      {"emission_steady_ns", frame.emission}, {"duplicate_events", frame.duplicate_events},
      {"dropped_events", frame.dropped_events}, {"invalid_event", frame.invalid},
      {"linearization_order_failures", frame.linearization_order_failures},
      {"callback_faults_before_emit", frame.callback_faults_before_emit},
      {"invalid_raw_clock_events", owner.invalid_raw}, {"dropped_frames", owner.dropped_frames},
      {"graph_before", frame.graph[0]}, {"graph_after", frame.graph[1]},
      {"optimizer_begin", frame.optimizer_begin}, {"linearizations", frame.linearizations},
      {"optimizer_finish", frame.optimizer_finish},
      {"geometric_inlier_verification", nullptr}, {"visual_observability", nullptr},
      {"same_world_recovery_qualification", nullptr}, {"qualification", "diagnostic-only"},
      {"native_qualified_position", false}};
  }
  Owner& get(const void* instance) {
    auto found = owners_.find(instance);
    if (found == owners_.end()) throw std::logic_error("Observer instance not registered");
    return found->second;
  }
  Frame* getFrame(Owner& owner, int64_t target) {
    if (target < 0) { ++owner.dropped_frames; return nullptr; }
    auto found = owner.frames.find(target);
    if (found != owner.frames.end()) return &found->second;
    if (owner.frames.size() >= 128) { ++owner.dropped_frames; return nullptr; }
    Frame& result = owner.frames.try_emplace(target).first->second;
    if (target <= owner.last_emitted) { result.invalid = true; result.revision_known = false; }
    return &result;
  }
  std::mutex mutex_;
  uint64_t next_epoch_ = 0;
  std::map<const void*, Owner> owners_;
};
}  // namespace walkthu_observer
