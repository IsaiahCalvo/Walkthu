// Original MIT authored diagnostics encoding/owner checks, no estimator or truth.
#include "diagnostics.h"
#include <iostream>
#include <limits>
using Json=walkthu_observer::Json;
int checks=0;
void check(bool value){if(!value)throw std::runtime_error("Authored encoding failure");++checks;}
int main() {
  constexpr int64_t T=1700000000000000001LL;
  const Json scope{{"source_clock","authored"},{"clock_epoch","clock1"},{"frame_epoch","world1"}};
  Json raw{{"local_instance_epoch",uint64_t(18446744073709551614ULL)},
    {"target_ns",T},{"consumed_raw_imu_ns",T+2500000},{"maximum_consumed_raw_gap_ns",5000000},
    {"emission_steady_ns",123},{"graph_before",Json{{"observation_keys",Json::array({Json{{"host_source_ns",T-1}}})}}},
    {"graph_after",nullptr},{"geometric_inlier_verification",nullptr},{"visual_observability",nullptr},
    {"same_world_recovery_qualification",nullptr},{"native_qualified_position",false}};
  const auto original=raw;auto encoded=walkthu_incremental_support::encode(raw,scope,2);
  check(raw==original);check(encoded["target_ns"]=="1700000000000000001");
  check(encoded["consumed_raw_imu_ns"]=="1700000000002500001");
  check(encoded["graph_before"]["observation_keys"][0]["host_source_ns"]=="1700000000000000000");
  check(encoded["local_instance_epoch"]=="18446744073709551614");
  check(encoded["geometric_inlier_verification"].is_null());check(!encoded["native_qualified_position"].get<bool>());
  raw["consumed_raw_imu_ns"]=-1;encoded=walkthu_incremental_support::encode(raw,scope,2);
  check(encoded["consumed_raw_imu_ns"].is_null());check(encoded["unavailable_clock_fields"].size()==1);
  raw["target_ns"]=std::numeric_limits<uint64_t>::max();bool rejected=false;
  try{walkthu_incremental_support::encode(raw,scope,2);}catch(const std::runtime_error&){rejected=true;}
  check(rejected);
  walkthu_observer::Collector collector;int first=0,second=0;
  check(collector.start(&first));check(collector.start(&second));
  auto missing=walkthu_incremental_support::encode(collector.snapshot(&first,T),scope,2);
  check(!missing["available"].get<bool>()&&!missing["metadata_complete"].get<bool>());
  check(missing["local_instance_epoch"].is_null());
  collector.raw(&first,T);check(!collector.snapshot(&second,T)["available"].get<bool>());
  check(collector.retire(&first));check(collector.start(&first));check(collector.retire(&first));check(collector.retire(&second));
  std::cout<<Json{{"passed",true},{"authored_controls",checks},{"numeric_backend_or_sensor_rows_executed",false},{"native_qualified_positions",0}}.dump()<<'\n';
}
