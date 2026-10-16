// Original Walkthu code. MIT; see ../LICENSE.
#pragma once
#include "core.h"
#include <map>
#include <algorithm>
#include <mutex>
#include <nlohmann/json.hpp>
namespace walkthu_continuity {
class Collector {
  std::map<const void*, Engine> owners;
  std::map<const void*, nlohmann::json> registrations;
  uint64_t next_generation = 0, last_source_generation = 0;
  bool callback_fault = false;
  std::mutex mutex;
 public:
  bool start(const void* owner) {
    std::lock_guard<std::mutex> lock(mutex);
    if (!owner || callback_fault || owners.count(owner) || owners.size() >= 4 || next_generation >= 64) return false;
    owners.emplace(owner, Engine(++next_generation)); return true;
  }
  bool retire(const void* owner) {
    const auto result=retirement(owner);
    return result.is_object() && result.at("retired")==true;
  }
  nlohmann::json retirement(const void* owner) {
    std::lock_guard<std::mutex> lock(mutex);
    auto it = owners.find(owner); if (it == owners.end()) return nullptr;
    const auto& e=it->second;
    const auto bound=registrations.find(owner);
    nlohmann::json result{{"contract","basalt-trial-continuity-retirement-v1"},
      {"retired",true},{"complete",!callback_fault && !e.broken && !e.frame.pending &&
        (!e.frame.sequence || e.frame.ended) && bound!=registrations.end() &&
        bound->second.at("complete")==true},
      {"registration",bound==registrations.end()?nlohmann::json(nullptr):bound->second},
      {"engine_generation",std::to_string(e.generation)},
      {"source_owned_engine_generation",std::to_string(e.source_generation)},
      {"last_frame_sequence",std::to_string(e.frame.sequence)},
      {"last_target_ns",e.last_target<0?nlohmann::json(nullptr):nlohmann::json(std::to_string(e.last_target))},
      {"initialization_count",e.initialization_count},{"world_establishment_count",e.world_establishment_count},
      {"physical_same_world",nullptr},{"provider_recovery_authorized",false}};
    it->second.retire(); registrations.erase(owner); owners.erase(it); return result;
  }
  void event(const void* owner, uint64_t source_generation, int64_t target, int event, int iteration,
             bool complete, bool equal, size_t bytes) {
    std::lock_guard<std::mutex> lock(mutex);
    auto it = owners.find(owner);
    if (it == owners.end()) { callback_fault = true; return; }
    if (event==1 && !it->second.source_generation) {
      if (source_generation<=last_source_generation) { callback_fault=true; return; }
      last_source_generation=source_generation;
    }
    it->second.observe(source_generation, target, event, iteration, complete, equal, bytes);
  }
  nlohmann::json registration(const void* owner, uint64_t observer_epoch,
      uint64_t diagnostic_epoch, uint32_t handle, const nlohmann::json& scope,
      const nlohmann::json& context) {
    std::lock_guard<std::mutex> lock(mutex);
    auto it = owners.find(owner);
    if (it == owners.end() || registrations.count(owner)) { callback_fault = true; return nullptr; }
    const auto& e = it->second;
    auto digest=[](const nlohmann::json& value) {
      if (!value.is_string()) return false;
      const auto s=value.get<std::string>();
      return s.size()==64 && std::all_of(s.begin(),s.end(),[](char c){return(c>='0'&&c<='9')||(c>='a'&&c<='f');});
    };
    const bool model = context.is_object() && context.contains("calibration_sha256") &&
      digest(context.at("calibration_sha256")) && context.contains("config_sha256") &&
      digest(context.at("config_sha256")) && context.contains("image_processing_identity") &&
      context.at("image_processing_identity").is_string() &&
      !context.at("image_processing_identity").get<std::string>().empty() &&
      context.at("image_processing_identity").get<std::string>().size()<=256;
    nlohmann::json value{{"contract","basalt-trial-continuity-registration-v1"},
      {"complete",!callback_fault && !e.broken && e.initialization_count==1 &&
        !e.world_establishment_count && !e.frame.sequence && e.source_generation>0 &&
        observer_epoch>0 && diagnostic_epoch>0 && handle>0 && model},
      {"frame_sequence_at_registration",0},{"initialization_count",e.initialization_count},
      {"world_establishment_count",e.world_establishment_count},
      {"engine_generation",std::to_string(e.generation)},
      {"source_owned_engine_generation",std::to_string(e.source_generation)},
      {"world_generation",std::to_string(e.source_generation)},
      {"observer_local_instance_epoch",std::to_string(observer_epoch)},
      {"diagnostic_owner_epoch",std::to_string(diagnostic_epoch)},
      {"handle",handle},{"source_clock",scope.at("source_clock")},
      {"clock_epoch",scope.at("clock_epoch")},{"frame_epoch",scope.at("frame_epoch")},
      {"context",context},{"restart_key",scope.at("frame_epoch").get<std::string>()+":"+std::to_string(handle)},
      {"physical_same_world",nullptr}};
    registrations.emplace(owner,value); return value;
  }
  nlohmann::json seal(const void* owner, int64_t target,
                      const nlohmann::json& observer, uint32_t handle,
                      const nlohmann::json& scope, const nlohmann::json& geometry) {
    std::lock_guard<std::mutex> lock(mutex);
    auto it = owners.find(owner);
    if (it == owners.end()) return nullptr;
    const auto& e = it->second; const auto& f = e.frame;
    const auto bound = registrations.find(owner);
    if (bound == registrations.end()) return nullptr;
    const auto& registration = bound->second;
    bool matched = false;
    const auto begin = observer.value("optimizer_begin", nlohmann::json(nullptr));
    const auto finish = observer.value("optimizer_finish", nlohmann::json(nullptr));
    if (begin.is_object() && begin.contains("attempted") && begin["attempted"].is_boolean()) {
      const bool attempted = begin["attempted"].get<bool>();
      if (!attempted && finish.is_null()) matched = e.certificate(target, false, 0, 0);
      if (attempted && finish.is_object() && finish.contains("iterations") &&
          finish["iterations"].is_number_integer() && finish.contains("rejected_iterations") &&
          finish["rejected_iterations"].is_number_integer()) {
        const int64_t n = finish["iterations"].get<int64_t>();
        const int64_t r = finish["rejected_iterations"].get<int64_t>();
        if (n >= 0 && n <= 64 && r >= 0 && r <= n)
          matched = e.certificate(target, true, uint32_t(n), uint32_t(r));
      }
    }
    const bool bindings = observer.value("metadata_complete",false) &&
      observer.value("source_emission_revision",nlohmann::json(nullptr))==0 &&
      observer.value("target_ns",nlohmann::json(nullptr))==std::to_string(target) &&
      observer.value("local_instance_epoch",nlohmann::json(nullptr))==registration.at("observer_local_instance_epoch") &&
      geometry.is_object() && geometry.value("diagnostic_owner_epoch",nlohmann::json(nullptr))==registration.at("diagnostic_owner_epoch") &&
      scope.at("source_clock")==registration.at("source_clock") &&
      scope.at("clock_epoch")==registration.at("clock_epoch") &&
      scope.at("frame_epoch")==registration.at("frame_epoch") && handle==registration.at("handle") &&
      geometry.value("calibration_sha256",nlohmann::json(nullptr))==registration.at("context").at("calibration_sha256") &&
      geometry.value("config_sha256",nlohmann::json(nullptr))==registration.at("context").at("config_sha256") &&
      geometry.value("image_processing_identity",nlohmann::json(nullptr))==registration.at("context").at("image_processing_identity");
    return {{"contract", "basalt-trial-continuity-v1"},
      {"complete", matched && !callback_fault && bindings && registration.at("complete")==true},
      {"registration",registration},
      {"observer_local_instance_epoch",registration.at("observer_local_instance_epoch")},
      {"diagnostic_owner_epoch",registration.at("diagnostic_owner_epoch")},
      {"consumed_raw_imu_ns",observer.value("consumed_raw_imu_ns",nlohmann::json(nullptr))},
      {"phase","sealed-post-optimize-and-marginalize-emission"},
      {"source_emission_revision",observer.value("source_emission_revision",nlohmann::json(nullptr))},
      {"engine_generation", std::to_string(e.generation)},
      {"source_owned_engine_generation", std::to_string(e.source_generation)},
      {"module_identity_scope", "independently-owned-host-module-instance-required"},
      {"model_binding", "immutable-loaded-model-of-this-registered-estimator"},
      {"initialization_count", e.initialization_count}, {"world_establishment_count", e.world_establishment_count},
      {"frame_sequence", std::to_string(f.sequence)}, {"target_ns", std::to_string(target)},
      {"handle", handle}, {"source_clock", scope.at("source_clock")},
      {"clock_epoch", scope.at("clock_epoch")}, {"frame_epoch", scope.at("frame_epoch")},
      {"backup_trials", f.backups}, {"accepted_trials", f.accepted},
      {"restore_returned_trials", f.restored}, {"exact_public_state_equal_restores", f.equal_restores},
      {"largest_snapshot_bytes", f.largest_snapshot},
      {"state_equality_scope", "current-and-linearized-poses-states-deltas-landmark-parameters-and-observations"},
      {"full_frame_rollback", false}, {"physical_same_world", nullptr},
      {"physical_accuracy", nullptr}, {"provider_recovery_authorized", false}};
  }
};
inline Collector& collector() { static Collector value; return value; }
}  // namespace walkthu_continuity
extern "C" void walkthu_basalt_continuity_v1(
    const void* owner, uint64_t source_generation, int64_t target, int32_t event, int32_t iteration,
    bool complete, bool equal, size_t bytes) {
  walkthu_continuity::collector().event(owner, source_generation, target, event, iteration, complete, equal, bytes);
}
