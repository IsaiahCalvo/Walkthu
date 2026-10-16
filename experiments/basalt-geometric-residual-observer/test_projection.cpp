// MIT authored containers, but projection equations/camera are REAL Basalt code.
// This is not an estimator, backend stub, device capture or trajectory fixture.
#define WALKTHU_RESIDUAL_IMPLEMENTATION
#include "residual_abi.h"
#include "residual_serializer.h"
#include <basalt/utils/ba_utils.h>
#include <basalt/camera/pinhole_camera.hpp>
#include <algorithm>
#include <cmath>
#include <fstream>
#include <iostream>
#include <map>
#include <stdexcept>
#include <type_traits>
#include <variant>
#include <vector>
#include "residual_observer.inc"

namespace {
walkthu_geometric::Phase captured;
uint64_t callbacks=0;
struct State {
  Sophus::SE3d pose;
  const Sophus::SE3d& getPose() const { return pose; }
};
struct Database {
  std::map<int,basalt::Keypoint<double>> landmarks;
  bool landmarkExists(int id) const { return landmarks.count(id); }
  const basalt::Keypoint<double>& getLandmark(int id) const { return landmarks.at(id); }
};
struct Camera { std::variant<basalt::PinholeCamera<double>> variant; };
struct Calibration {
  std::vector<Camera> intrinsics;
  std::vector<Sophus::SE3d> T_i_c;
  std::vector<Eigen::Vector2i> resolution;
};
struct Model {
  Database lmdb; Calibration calib;
  std::map<int64_t,State> frame_states,frame_poses;
  double huber_thresh=1,obs_std_dev=.5;
  mutable size_t getters=0;
  State getPoseStateWithLin(int64_t ns) const {
    ++getters;
    if(frame_poses.count(ns)) return frame_poses.at(ns);
    return frame_states.at(ns);
  }
};
struct Measurement { std::vector<std::map<size_t,int>> observations{1}; };
Model model() {
  Model m;
  Eigen::Vector4d parameters; parameters<<100,100,50,50;
  m.calib.intrinsics.push_back(Camera{basalt::PinholeCamera<double>(parameters)});
  m.calib.T_i_c.emplace_back(); m.calib.resolution.emplace_back(100,100);
  m.frame_states.emplace(0,State{}); m.frame_states.emplace(100,State{});
  basalt::Keypoint<double> point;
  point.direction.setZero(); point.inv_dist=1; point.host_kf_id=basalt::TimeCamId(0,0);
  point.obs.emplace(basalt::TimeCamId(100,0),Eigen::Vector2d(53,54));
  m.lmdb.landmarks.emplace(0,point); return m;
}
}
extern "C" void walkthu_basalt_current_reprojection_v1(const void*,int64_t target,uint32_t,
    const WalkthuResidualPhaseV1* h,const WalkthuResidualKeyV1* k,size_t n) noexcept {
  ++callbacks;
  try { captured=walkthu_geometric::copy_phase(target,h,k,n); }
  catch(...) { std::terminate(); }
}

int main(int argc,char** argv) {
  unsigned checks=0;
#define CHECK(condition) do { ++checks; if(!(condition)) throw std::runtime_error("authored check line "+std::to_string(__LINE__)); } while(false)
  try {
    auto m=model(); Measurement measurement; measurement.observations[0].emplace(0,0);
    walkthuObserveCurrentReprojection(m,&m,100,0,measurement);
    CHECK(captured.complete()); CHECK(captured.keys.size()==1); CHECK(captured.keys[0].id==0);
    CHECK(captured.keys[0].status==WALKTHU_FINITE_RESIDUAL); CHECK(captured.all.maximum_px==5);
    CHECK(captured.all.sse_px2==25); CHECK(captured.older_host.count==1); CHECK(captured.host_self.count==0);
    Eigen::Vector2d actual;
    const auto& point=m.lmdb.landmarks.at(0);
    CHECK(basalt::linearizePoint(point.obs.at(basalt::TimeCamId(100,0)),point,
        Eigen::Matrix4d::Identity().eval(),std::get<0>(m.calib.intrinsics[0].variant),actual));
    CHECK(captured.keys[0].norm_px==actual.norm());
    m.lmdb.landmarks.at(0).obs.at(basalt::TimeCamId(100,0))=Eigen::Vector2d(50,50);
    walkthuObserveCurrentReprojection(m,&m,100,0,measurement);
    CHECK(captured.all.sse_px2==0); CHECK(captured.all.at_or_below_huber_transition==1);
    m.lmdb.landmarks.at(0).direction=Eigen::Vector2d(2,0); // Genuine pinhole back hemisphere.
    walkthuObserveCurrentReprojection(m,&m,100,0,measurement);
    CHECK(captured.keys[0].status==WALKTHU_INVALID_PROJECTION); CHECK(captured.all.count==0);
    m=model(); m.lmdb.landmarks.at(0).obs.at(basalt::TimeCamId(100,0))[0]=std::numeric_limits<double>::quiet_NaN();
    walkthuObserveCurrentReprojection(m,&m,100,0,measurement);
    CHECK(captured.keys[0].status==WALKTHU_NONFINITE_RESIDUAL);
    m=model();
    Eigen::Vector4d bad_parameters; bad_parameters<<100,100,std::numeric_limits<double>::quiet_NaN(),50;
    m.calib.intrinsics[0].variant=basalt::PinholeCamera<double>(bad_parameters);
    walkthuObserveCurrentReprojection(m,&m,100,0,measurement);
    CHECK(captured.keys[0].status==WALKTHU_INVALID_CALIBRATION); CHECK(m.getters==0);
    m=model(); m.frame_states.erase(0);
    walkthuObserveCurrentReprojection(m,&m,100,0,measurement);
    CHECK(captured.keys[0].status==WALKTHU_MISSING_STATE); CHECK(m.getters==0);
    m=model(); m.lmdb.landmarks.at(0).obs.clear();
    walkthuObserveCurrentReprojection(m,&m,100,1,measurement);
    CHECK(captured.keys[0].status==WALKTHU_STORED_CURRENT_ABSENT); CHECK(m.lmdb.landmarks.at(0).obs.empty());
    m=model(); m.lmdb.landmarks.at(0).host_kf_id=basalt::TimeCamId(100,0);
    walkthuObserveCurrentReprojection(m,&m,100,1,measurement);
    CHECK(captured.host_self.count==1); CHECK(captured.older_host.count==0);
    m=model(); measurement.observations[0].clear();
    walkthuObserveCurrentReprojection(m,&m,100,0,measurement);
    CHECK(captured.header.source_keys==0); CHECK(captured.all.count==0);
    CHECK(walkthu_geometric::phase(captured).at("all").at("rmse_px").is_null());
    measurement.observations[0].emplace(size_t(INT32_MAX)+1,0);
    walkthuObserveCurrentReprojection(m,&m,100,0,measurement);
    CHECK(captured.keys[0].status==WALKTHU_INVALID_KEY); CHECK(!captured.keys[0].id_known);
    WalkthuResidualKeyV1 key{}; key.id_known=key.associated=key.stored_current=key.host_known=1;
    key.status=WALKTHU_FINITE_RESIDUAL; key.host_source_ns=0; key.host_kind=2;
    key.calibrated_width=key.calibrated_height=100; key.norm_px=1e308;
    WalkthuResidualPhaseV1 header{1,0,1,1,0,1,.5};
    auto overflow=walkthu_geometric::copy_phase(100,&header,&key,1);
    CHECK(!overflow.complete()); CHECK(!overflow.all.sse_complete);
    CHECK(walkthu_geometric::phase(overflow).at("all").at("sse_px2").is_null());
    header.source_keys=4097; header.dropped_keys=4096;
    auto dropped=walkthu_geometric::copy_phase(100,&header,&key,1);
    CHECK(!dropped.complete()); CHECK(dropped.header.dropped_keys==4096);
    header.source_keys=1; header.dropped_keys=0; key.norm_px=5;
    walkthu_geometric::Collector collector;
    CHECK(collector.start(&m));
    collector.capture(&m,100,0,&header,&key,1); CHECK(!collector.retire(&m));
    collector.capture(&m,100,1,&header,&key,1);
    auto snapshot=collector.take(&m,100); CHECK(snapshot.pre.complete()); CHECK(snapshot.post.complete());
    auto sealed=walkthu_geometric::Json{{"target_ns","100"},{"consumed_raw_imu_ns","101"},
      {"local_instance_epoch","1"},{"source_clock","authored-ns"},{"clock_epoch","epoch"},{"frame_epoch","frame"},
      {"source_emission_revision",0},{"reactor_handle",1}};
    walkthu_geometric::Context context{std::string(64,'a'),std::string(64,'b'),"restart","authored-100x100-identity"};
    auto packet=walkthu_geometric::encode(snapshot,sealed,context,0);
    CHECK(packet.at("metadata_complete")==true); CHECK(packet.at("geometric_inlier_verification").is_null());
    CHECK(packet.at("native_qualified_position")==false); CHECK(collector.retire(&m));
    if(argc==2) {
      std::ifstream previous(argv[1]); if(previous.good()) throw std::runtime_error("fresh authored packet output required");
      std::ofstream output(argv[1]); if(!output) throw std::runtime_error("authored packet output unavailable");
      output<<packet.dump(2)<<'\n'; output.close(); CHECK(bool(output));
    } else if(argc!=1) throw std::runtime_error("unexpected authored-test argument");
    CHECK(collector.start(&m));
    auto missing=collector.take(&m,200); CHECK(!missing.lifecycle_valid);
    collector.capture(&m,200,0,&header,&key,1); // Late callbacks cannot revise missing sealed metadata.
    CHECK(!collector.take(&m,200).lifecycle_valid); CHECK(collector.retire(&m));
    walkthu_geometric::Collector duplicate;
    CHECK(duplicate.start(&m)); CHECK(!duplicate.start(&m));
    duplicate.capture(&m,100,0,&header,&key,1); duplicate.capture(&m,100,1,&header,&key,1);
    CHECK(!duplicate.take(&m,100).lifecycle_valid); CHECK(duplicate.retire(&m));
    std::cout<<"{\"authored_checks\":"<<checks<<",\"callbacks\":"<<callbacks<<",\"passed\":true,\"backend_or_public_data\":false}\n";
    return 0;
  } catch(const std::exception& error) { std::cerr<<error.what()<<'\n'; return 1; }
}
