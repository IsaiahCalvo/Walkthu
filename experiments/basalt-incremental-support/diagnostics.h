// Original MIT representation adapter. It derives no health or physical metric.
#pragma once
#include "collector.h"
namespace walkthu_incremental_support {
using Json=walkthu_observer::Json;
inline void clock(Json& object,const char* key,Json& unavailable,const std::string& prefix="") {
  if (!object.contains(key)) return;
  const auto& value=object.at(key);
  if (!value.is_number_integer() || (value.is_number_unsigned() && value.get<uint64_t>()>INT64_MAX))
    throw std::runtime_error("Observer clock must be exact signed integer");
  const auto raw=value.get<int64_t>();
  if (raw<0) { object[key]=nullptr; unavailable.push_back(prefix+key); }
  else object[key]=std::to_string(raw);
}
inline Json encode(Json packet,const Json& scope,uint32_t handle) {
  Json unavailable=Json::array();
  for(const char* key:{"target_ns","consumed_raw_imu_ns","maximum_consumed_raw_gap_ns","emission_steady_ns"})
    clock(packet,key,unavailable);
  for(const char* phase:{"graph_before","graph_after"}) {
    if(!packet.contains(phase)||packet.at(phase).is_null())continue;
    auto& graph=packet.at(phase);
    for(auto& key:graph.at("observation_keys"))clock(key,"host_source_ns",unavailable,std::string(phase)+".");
  }
  if(packet.contains("local_instance_epoch")) {
    const auto& epoch=packet.at("local_instance_epoch");
    if(!epoch.is_number_unsigned() && (!epoch.is_number_integer()||epoch.get<int64_t>()<0))
      throw std::runtime_error("Invalid actual observer epoch");
    packet["local_instance_epoch"]=std::to_string(epoch.get<uint64_t>());
  } else packet["local_instance_epoch"]=nullptr;
  for(const char* key:{"source_clock","clock_epoch","frame_epoch"})packet[key]=scope.at(key);
  packet["reactor_handle"]=handle;
  packet["clock_encoding"]="exact nonnegative signed-int64 decimal strings; negative internal sentinel is null";
  packet["unavailable_clock_fields"]=std::move(unavailable);
  for(const char* key:{"geometric_inlier_verification","visual_observability","same_world_recovery_qualification"}) {
    if(packet.contains(key)&&!packet.at(key).is_null())throw std::runtime_error("Observer cannot qualify physical geometry");
    packet[key]=nullptr;
  }
  if(packet.value("native_qualified_position",false))throw std::runtime_error("Observer cannot qualify native pose");
  packet["native_qualified_position"]=false;packet["qualification"]="diagnostic-only";
  return packet;
}
} // namespace walkthu_incremental_support
