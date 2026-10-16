// MIT. Scalar residuals only: no source coordinates, poses, GT or noise claims.
#pragma once
#include "residual_collector.h"
#include <nlohmann/json.hpp>
#include <string>
namespace walkthu_geometric {
using Json=nlohmann::json;
inline const char* status_name(uint32_t status) {
  static const char* names[]={"unassociated","stored-current-absent","missing-state","invalid-key",
    "invalid-calibration","invalid-projection","nonfinite-residual","finite-residual","invalid-host","nonfinite-state"};
  return status<10 ? names[status] : "unknown-status";
}
inline bool canonical_ns(const Json& v) {
  if(!v.is_string()) return false;
  const auto s=v.get<std::string>();
  return !s.empty() && s.size()<=19 && (s.size()==1 || s[0]!='0') &&
    s.find_first_not_of("0123456789")==std::string::npos &&
    (s.size()<19 || s<="9223372036854775807");
}
inline bool digest(const std::string& s) {
  return s.size()==64 && s.find_first_not_of("0123456789abcdef")==std::string::npos;
}
struct Context {
  std::string calibration_sha256,config_sha256,restart_key;
  // Optional exact upstream image-size/processing identity, supplied by actual
  // caller. Empty remains unknown; a label alone never proves camera geometry.
  std::string image_processing_identity;
};
inline Json moments(const Moments& m) {
  const bool squared_known=m.sse_complete;
  return Json{{"finite_count",m.count},{"sse_px2",squared_known?Json(m.sse_px2):Json(nullptr)},
    {"rmse_px",m.count && squared_known?Json(std::sqrt(m.sse_px2/m.count)):Json(nullptr)},
    {"maximum_norm_px",m.count?Json(m.maximum_px):Json(nullptr)},
    {"at_or_below_existing_huber_transition",m.at_or_below_huber_transition},
    {"squared_error_overflows",m.squared_error_overflows},{"sse_complete",m.sse_complete},
    {"norm_bin_counts",m.bins}};
}
inline Json phase(const Phase& p) {
  if(!p.present) return nullptr;
  Json statuses=Json::object();
  for(uint32_t i=0;i<10;++i) statuses[status_name(i)]=p.status_counts[i];
  Json keys=Json::array();
  for(const auto& k:p.keys) {
    const double squared=k.norm_px*k.norm_px;
    keys.push_back(Json{{"camera",k.camera},{"id",k.id_known?Json(k.id):Json(nullptr)},
      {"status",status_name(k.status)},{"associated",k.associated==1},{"stored_current",k.stored_current==1},
      {"host_source_ns",k.host_known?Json(std::to_string(k.host_source_ns)):Json(nullptr)},
      {"host_camera",k.host_known?Json(k.host_camera):Json(nullptr)},{"host_kind",k.host_kind},
      {"calibrated_width",k.calibrated_width?Json(k.calibrated_width):Json(nullptr)},
      {"calibrated_height",k.calibrated_height?Json(k.calibrated_height):Json(nullptr)},
      {"norm_px",k.status==WALKTHU_FINITE_RESIDUAL?Json(k.norm_px):Json(nullptr)},
      {"squared_error_px2",k.status==WALKTHU_FINITE_RESIDUAL && std::isfinite(squared)?Json(squared):Json(nullptr)}});
  }
  const bool source_known=(p.header.helper_flags & 7u)==0;
  return Json{{"metadata_complete",p.complete()},{"contract_valid",p.contract_valid},
    {"helper_flags",p.header.helper_flags},{"source_key_count_known",source_known},
    {"source_keys",source_known?Json(p.header.source_keys):Json(nullptr)},
    {"retained_keys",p.keys.size()},{"dropped_keys",source_known?Json(p.header.dropped_keys):Json(nullptr)},
    {"associated_among_retained",p.associated},{"stored_current_among_retained",p.stored},
    {"statuses",statuses},{"all",moments(p.all)},{"host_self",moments(p.host_self)},
    {"older_host",moments(p.older_host)},{"other_camera_same_time",moments(p.other_camera_same_time)},
    {"residual_available_for_every_stored_current",p.stored>0 && p.stored==p.all.count},
    {"valid_projection_fraction_of_stored_current",p.stored?Json(double(p.all.count)/p.stored):Json(nullptr)},
    {"huber_transition_px",std::isfinite(p.header.huber_transition_px) && p.header.huber_transition_px>0?Json(p.header.huber_transition_px):Json(nullptr)},
    {"observation_stddev_px",std::isfinite(p.header.observation_stddev_px) && p.header.observation_stddev_px>0?Json(p.header.observation_stddev_px):Json(nullptr)},
    {"keys",keys}};
}
inline Json encode(const Snapshot& s,const Json& sealed,const Context& context,uint64_t faults_before_seal) {
  bool bound=s.registered && s.lifecycle_valid && s.target_ns>=0 && sealed.is_object();
  for(const char* key:{"target_ns","consumed_raw_imu_ns","local_instance_epoch"})
    bound=bound && sealed.contains(key) && canonical_ns(sealed.at(key));
  for(const char* key:{"source_clock","clock_epoch","frame_epoch"})
    bound=bound && sealed.contains(key) && sealed.at(key).is_string() &&
      !sealed.at(key).get<std::string>().empty() && sealed.at(key).get<std::string>().size()<=256;
  bound=bound && sealed.contains("source_emission_revision") &&
    (sealed.at("source_emission_revision").is_number_unsigned() || sealed.at("source_emission_revision").is_number_integer()) &&
    sealed.at("source_emission_revision")==0 && sealed.contains("reactor_handle") &&
    (sealed.at("reactor_handle").is_number_unsigned() || sealed.at("reactor_handle").is_number_integer()) &&
    sealed.at("reactor_handle").get<int64_t>()>=0 && sealed.at("reactor_handle").get<uint64_t>()<=UINT32_MAX;
  bound=bound && sealed.at("target_ns")==std::to_string(s.target_ns) &&
    digest(context.calibration_sha256) && digest(context.config_sha256) &&
    !context.restart_key.empty() && context.restart_key.size()<=256 &&
    !context.image_processing_identity.empty() && context.image_processing_identity.size()<=256;
  Json binding=Json::object();
  for(const char* key:{"target_ns","consumed_raw_imu_ns","source_clock","clock_epoch","frame_epoch",
                       "local_instance_epoch","source_emission_revision","reactor_handle"})
    binding[key]=sealed.is_object() && sealed.contains(key)?sealed.at(key):Json(nullptr);
  return Json{{"schema","walkthu-current-observation-reprojection-v1"},{"available",s.registered},
    {"diagnostic_target_ns",s.target_ns>=0?Json(std::to_string(s.target_ns)):Json(nullptr)},
    {"binding_complete",bound},{"metadata_complete",bound && s.pre.complete() && s.post.complete() && faults_before_seal==0 && s.dropped_frames==0},
    {"binding",binding},{"diagnostic_owner_epoch",std::to_string(s.local_epoch)},
    {"calibration_sha256",context.calibration_sha256},{"config_sha256",context.config_sha256},
    {"restart_key",context.restart_key},{"image_processing_identity",context.image_processing_identity.empty()?Json(nullptr):Json(context.image_processing_identity)},
    {"image_processing_scope_known",!context.image_processing_identity.empty()},
    {"binding_authority","caller must verify actual files/scope; no physical calibration claim"},
    {"phase_scope",{"PRE: stored existing current observations before triangulation/optimization",
                     "POST: stored current observations after optimize_and_marg"}},
    {"pre",phase(s.pre)},{"post",phase(s.post)},{"callback_faults_before_seal",faults_before_seal},
    {"dropped_frames",s.dropped_frames},{"norm_bin_upper_edges_px",bin_edges_px},
    {"norm_bin_rule","first inclusive upper edge; final bin greater than128px"},
    {"units","raw calibrated-image pixels and squared pixels; no robust weighting"},
    {"geometric_inlier_verification",nullptr},{"visual_observability",nullptr},
    {"same_world_recovery_qualification",nullptr},{"physical_pose_covariance",nullptr},
    {"native_qualified_position",false},{"qualification","diagnostic-only"}};
}
} // namespace walkthu_geometric
