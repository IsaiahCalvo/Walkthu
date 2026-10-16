// Authored mechanical metadata checks; no raw/source trajectory or sensors.
#include "collector.h"
#include <iostream>
#include <limits>
using walkthu_observer::Collector;
using walkthu_observer::Json;
int checks = 0;
void check(bool value) { if (!value) throw std::runtime_error("Authored metadata check failed"); ++checks; }
void graph(Collector& c, const void* owner, int64_t t, int phase) {
  const uint32_t cameras[] = {0, 1}, ids[] = {42, 42}, hosts_cam[] = {0, 0};
  const int64_t hosts[] = {0, 0};
  c.graph(owner,t,phase,cameras,ids,hosts,hosts_cam,2,2,2,0,0,1,2);
}
void prepare(Collector& c, const void* owner, int64_t t, bool attempted) {
  graph(c,owner,t,0); c.begin(owner,t,attempted,attempted?5:1);
  if (attempted) {
    c.linearization(owner,t,0,1,3.0);
    c.finish(owner,t,1,1,1,0,"",0);
  }
  graph(c,owner,t,1);
}
int main() {
  int first=0,second=0,third=0,fourth=0,fifth=0;
  Collector c;
  check(c.start(&first)); check(!c.start(&first)); check(!c.start(nullptr));
  c.raw(&first,5); prepare(c,&first,2,false); c.emit(&first,2);
  const Json warmup=c.snapshot(&first,2);
  check(warmup.at("metadata_complete"));
  check(warmup.at("optimizer_finish").is_null());
  check(warmup.at("graph_before").at("associated_observation_keys")==2);
  check(warmup.at("graph_before").at("unique_associated_ids")==1);
  check(warmup.at("geometric_inlier_verification").is_null());
  check(warmup.at("visual_observability").is_null());
  check(!warmup.at("native_qualified_position").get<bool>());
  check(!c.retire(&first));
  // Later source failure cannot rewrite an already emitted metadata packet.
  c.raw(&first,4);
  check(c.snapshot(&first,2)==warmup);
  Json detached=c.snapshot(&first,2);detached["graph_before"]["observation_keys"][0]["internal_lmdb_id"]=9;
  check(c.snapshot(&first,2)==warmup);
  check(c.take(&first,2)==warmup);check(!c.snapshot(&first,2).at("available").get<bool>());
  check(c.retire(&first));check(c.start(&first));
  c.raw(&first,15);prepare(c,&first,12,true);c.emit(&first,12);
  const Json optimized=c.take(&first,12);
  check(optimized.at("metadata_complete"));
  check(optimized.at("optimizer_finish").at("converged"));
  check(optimized.at("optimizer_finish").at("terminated"));
  check(optimized.at("local_instance_epoch")!=warmup.at("local_instance_epoch"));
  check(optimized.at("invalid_raw_clock_events")==0);
  // Once an old frame is consumed, a late old target never invents revision0.
  prepare(c,&first,12,false);c.emit(&first,12);
  const Json stale=c.take(&first,12);
  check(!stale.at("metadata_complete").get<bool>());
  check(stale.at("source_emission_revision").is_null());
  check(c.start(&second));c.raw(&second,25);prepare(c,&second,22,false);c.emit(&second,22);
  check(c.snapshot(&second,22).at("consumed_raw_imu_ns")==25);
  check(!c.snapshot(&first,22).at("available").get<bool>());
  // Missing finish, wrong event order and nonfinite errors stay incomplete.
  graph(c,&first,32,0);c.begin(&first,32,1,5);c.linearization(&first,32,0,1,1.0);
  graph(c,&first,32,1);c.raw(&first,35);c.emit(&first,32);
  check(!c.take(&first,32).at("metadata_complete").get<bool>());
  graph(c,&first,42,0);c.begin(&first,42,1,5);
  c.linearization(&first,42,0,1,std::numeric_limits<double>::infinity());
  c.finish(&first,42,0,0,1,0,"",0);graph(c,&first,42,1);c.raw(&first,45);c.emit(&first,42);
  const Json nonfinite=c.take(&first,42);
  check(!nonfinite.at("metadata_complete").get<bool>());
  check(nonfinite.at("linearizations")[0].at("linearization_error").is_null());
  // Original optimizer indices increase strictly; finish count is beyond last.
  graph(c,&first,44,0);c.begin(&first,44,1,5);
  c.linearization(&first,44,0,1,1.0);c.linearization(&first,44,0,1,1.0);
  c.finish(&first,44,1,1,1,0,"",0);graph(c,&first,44,1);c.emit(&first,44);
  const Json duplicate_iteration=c.take(&first,44);
  check(!duplicate_iteration.at("metadata_complete").get<bool>());
  check(duplicate_iteration.at("linearization_order_failures")==1);
  graph(c,&first,46,0);c.begin(&first,46,1,5);
  c.linearization(&first,46,0,1,1.0);c.linearization(&first,46,2,1,1.0);c.linearization(&first,46,1,1,1.0);
  c.finish(&first,46,0,0,2,0,"",0);graph(c,&first,46,1);c.raw(&first,49);c.emit(&first,46);
  const Json retrograde=c.take(&first,46);
  check(!retrograde.at("metadata_complete").get<bool>());
  check(retrograde.at("linearization_order_failures")==2);
  graph(c,&first,48,0);c.begin(&first,48,1,5);c.linearization(&first,48,0,1,1.0);
  c.finish(&first,48,1,0,1,0,"",0);graph(c,&first,48,1);c.emit(&first,48);
  check(!c.take(&first,48).at("metadata_complete").get<bool>());
  // A prior bridge fault fails metadata closed; a later fault cannot rewrite it.
  prepare(c,&first,50,false);c.raw(&first,51);c.emit(&first,50,1);
  const Json faulted=c.take(&first,50);
  check(!faulted.at("metadata_complete").get<bool>());
  check(faulted.at("callback_faults_before_emit")==1);
  // Invalid integer IDs are counted as rejected, not silently re-labeled.
  uint32_t camera=0,id=uint32_t(INT32_MAX)+1,host_camera=0;int64_t host=0;
  c.graph(&first,52,0,&camera,&id,&host,&host_camera,1,1,1,0,0,1,1);
  c.begin(&first,52,0,1);graph(c,&first,52,1);c.raw(&first,55);c.emit(&first,52);
  const Json bad_id=c.take(&first,52);
  check(!bad_id.at("metadata_complete").get<bool>());
  check(bad_id.at("graph_before").at("collector_rejected_keys")==1);
  // Source array ownership ends at callback return.
  id=17;c.graph(&first,62,0,&camera,&id,&host,&host_camera,1,1,1,0,0,1,1);id=99;
  c.begin(&first,62,0,1);graph(c,&first,62,1);c.raw(&first,65);c.emit(&first,62);
  check(c.take(&first,62).at("graph_before").at("observation_keys")[0].at("internal_lmdb_id")==17);
  // Source/collector overflow and duplicate emissions remain explicit failures.
  c.graph(&first,72,0,nullptr,nullptr,nullptr,nullptr,4097,4097,4097,0,0,1,1);
  c.begin(&first,72,0,1);graph(c,&first,72,1);c.raw(&first,75);c.emit(&first,72);
  check(!c.take(&first,72).at("metadata_complete").get<bool>());
  // A known failed solver remains complete diagnostic data, not tracking health.
  graph(c,&first,76,0);c.begin(&first,76,1,5);c.linearization(&first,76,0,1,3.0);
  c.finish(&first,76,0,1,1,1,"maximum damping",15);graph(c,&first,76,1);c.raw(&first,79);c.emit(&first,76);
  const Json known_failure=c.take(&first,76);
  check(known_failure.at("metadata_complete"));
  check(!known_failure.at("optimizer_finish").at("converged").get<bool>());
  check(!known_failure.at("native_qualified_position").get<bool>());
  prepare(c,&first,82,false);c.raw(&first,85);c.emit(&first,82);c.emit(&first,82);
  check(c.take(&first,82).at("source_emission_revision")==0);
  const Json revised=c.take(&first,82);check(revised.at("source_emission_revision")==1);
  check(!revised.at("metadata_complete").get<bool>());
  check(c.start(&third));check(c.start(&fourth));check(!c.start(&fifth));
  check(c.retire(&third));check(c.retire(&fourth));
  check(c.take(&second,22).at("metadata_complete"));check(c.retire(&second));check(c.retire(&first));
  bool unknown=false;try{c.raw(&first,100);}catch(const std::logic_error&){unknown=true;}check(unknown);
  std::cout << Json{{"authored_checks",checks},{"passed",true},{"source_sensor_rows_read",false},{"native_qualified_positions",0}}.dump()<<'\n';
}
