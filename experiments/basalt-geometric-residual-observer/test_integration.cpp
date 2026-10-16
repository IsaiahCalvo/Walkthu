// MIT. Actual bridge/collector/serializer plumbing; no estimator or device rows.
#include "residual_integration.h"
#include <fstream>
#include <iostream>
#include <stdexcept>

int main(int argc,char** argv) {
  unsigned checks=0;
#define CHECK(condition) do { ++checks; if(!(condition)) throw std::runtime_error("integration check line "+std::to_string(__LINE__)); } while(false)
  try {
    int actual_owner;
    const int64_t target=100;
    walkthu_geometric::register_actual_engine(&actual_owner);
    WalkthuResidualPhaseV1 header{1,0,1,0,0,1,.5};
    walkthu_basalt_current_reprojection_v1(&actual_owner,target,0,&header,nullptr,0);
    walkthu_basalt_current_reprojection_v1(&actual_owner,target,1,&header,nullptr,0);
    auto sealed=walkthu_geometric::Json{{"target_ns","100"},{"consumed_raw_imu_ns","101"},
      {"local_instance_epoch","1"},{"source_clock","authored-ns"},{"clock_epoch","epoch"},
      {"frame_epoch","frame"},{"source_emission_revision",0},{"reactor_handle",1}};
    auto value=walkthu_geometric::optional_extension(&actual_owner,target,sealed,"frame",1);
    CHECK(value.is_object()); CHECK(value.at("available")==true);
    CHECK(value.at("pre").at("all").at("finite_count")==0);
    CHECK(value.at("pre").at("all").at("rmse_px").is_null());
    // No build supplied actual input hashes/processing identity. Never claim a
    // complete artifact binding merely because phase callbacks arrived.
    CHECK(value.at("binding_complete")==false); CHECK(value.at("metadata_complete")==false);
    CHECK(value.at("calibration_sha256")==""); CHECK(value.at("native_qualified_position")==false);
    walkthu_geometric::retire_actual_engine(&actual_owner);
    CHECK(walkthu_geometric::callback_faults()==0);

    // Exercise the real ABI->collector->serializer on an authored scalar; the
    // separate real-projection program checks this 5px value against Basalt.
    walkthu_geometric::register_actual_engine(&actual_owner);
    WalkthuResidualKeyV1 finite{};
    finite.id_known=finite.associated=finite.stored_current=finite.host_known=1;
    finite.status=WALKTHU_FINITE_RESIDUAL; finite.host_source_ns=0; finite.host_kind=2;
    finite.calibrated_width=finite.calibrated_height=100; finite.norm_px=5;
    header.source_keys=1;
    walkthu_basalt_current_reprojection_v1(&actual_owner,100,0,&header,&finite,1);
    walkthu_basalt_current_reprojection_v1(&actual_owner,100,1,&header,&finite,1);
    auto snapshot=walkthu_geometric::collector().take(&actual_owner,100);
    walkthu_geometric::Context context{std::string(64,'a'),std::string(64,'b'),"restart","authored-100x100-identity"};
    auto packet=walkthu_geometric::encode(snapshot,sealed,context,walkthu_geometric::callback_faults());
    CHECK(packet.at("metadata_complete")==true); CHECK(packet.at("pre").at("all").at("sse_px2")==25);
    CHECK(packet.at("geometric_inlier_verification").is_null()); CHECK(packet.at("native_qualified_position")==false);
    if(argc==2) {
      std::ifstream previous(argv[1]); if(previous.good()) throw std::runtime_error("fresh authored packet required");
      std::ofstream stream(argv[1]); if(!stream) throw std::runtime_error("authored packet unavailable");
      stream<<packet.dump(2)<<'\n';stream.close();CHECK(bool(stream));
    } else if(argc!=1) throw std::runtime_error("unexpected authored-test argument");
    walkthu_geometric::retire_actual_engine(&actual_owner);

    walkthu_geometric::register_actual_engine(&actual_owner);
    std::vector<WalkthuResidualKeyV1> keys(4096);
    header.source_keys=keys.size();
    for(size_t i=0;i<keys.size();++i) {
      keys[i].id=uint32_t(i); keys[i].id_known=1;
      keys[i].status=WALKTHU_UNASSOCIATED; keys[i].host_source_ns=-1;
    }
    walkthu_basalt_current_reprojection_v1(&actual_owner,200,0,&header,keys.data(),keys.size());
    walkthu_basalt_current_reprojection_v1(&actual_owner,200,1,&header,keys.data(),keys.size());
    sealed["target_ns"]="200";
    auto oversized=walkthu_geometric::optional_extension(&actual_owner,200,sealed,"frame",1);
    CHECK(oversized.is_null()); CHECK(walkthu_geometric::callback_faults()==1);
    walkthu_geometric::retire_actual_engine(&actual_owner);
    CHECK(walkthu_geometric::callback_faults()==1); // Fault cannot vanish at restart.
    std::cout<<"{\"passed\":true,\"authored_checks\":"<<checks<<",\"backend_or_public_data\":false}\n";
    return 0;
  } catch(const std::exception& error) { std::cerr<<error.what()<<'\n'; return 1; }
}
