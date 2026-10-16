// MIT. Actual collector controls; no Eigen, JSON, estimator, data or device.
#include "residual_collector.h"
#include <iostream>
#include <stdexcept>
int main() {
  unsigned checks=0;
#define CHECK(v) do { ++checks; if(!(v)) throw std::runtime_error("collector check line "+std::to_string(__LINE__)); } while(false)
  try {
    int engine;
    WalkthuResidualPhaseV1 header{1,0,1,0,0,1,.5};
    walkthu_geometric::Collector collector;
    CHECK(collector.start(&engine));
    collector.capture(&engine,100,0,&header,nullptr,0);
    collector.capture(&engine,100,1,&header,nullptr,0);
    CHECK(!collector.start(&engine)); // Existing old phases cannot gain new owner.
    collector.capture(&engine,200,0,&header,nullptr,0); // Invalid owner cannot add rows.
    auto stale=collector.take(&engine,100);
    CHECK(!stale.registered);CHECK(!stale.lifecycle_valid);
    CHECK(!stale.pre.present && !stale.post.present);
    CHECK(collector.retire(&engine)); // No new200 slot was admitted.
    CHECK(collector.start(&engine));
    collector.capture(&engine,300,0,&header,nullptr,0);
    collector.capture(&engine,300,1,&header,nullptr,0);
    auto fresh=collector.take(&engine,300);
    CHECK(fresh.registered && fresh.lifecycle_valid);
    CHECK(fresh.local_epoch>stale.local_epoch);
    CHECK(fresh.pre.complete() && fresh.post.complete());
    CHECK(collector.retire(&engine));
    std::cout<<"{\"passed\":true,\"authored_checks\":"<<checks<<",\"stale_phase_exposure\":false,\"backend_or_data\":false}\n";
    return 0;
  } catch(const std::exception& e) { std::cerr<<e.what()<<'\n';return 1; }
}
