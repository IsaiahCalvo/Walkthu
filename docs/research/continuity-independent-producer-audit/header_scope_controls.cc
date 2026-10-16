// SPDX-License-Identifier: MIT
// Authored interface stubs exercise the ACTUAL snapshot/core headers. No Eigen,
// estimator, images, poses from data, SDK, module, or numerical method execution.
#include "/workspace/scratch/indoor-basalt-original-native-profile/experiments/basalt-solver-health/continuity/snapshot.h"
#include "/workspace/scratch/indoor-basalt-original-native-profile/experiments/basalt-solver-health/continuity/core.h"
#include <array>
#include <cassert>
#include <iostream>
#include <limits>
#include <map>
using walkthu_continuity::Engine;
using walkthu_continuity::Snapshot;
struct Matrix {
  std::array<double,3> values{{0,0,0}};
  int rows() const {return 3;} int cols() const {return 1;}
  double operator()(int r,int) const {return values.at(r);}
};
struct Pose {std::array<double,7> values{{0,0,0,0,0,0,1}};const double* data() const{return values.data();}};
struct State {int64_t t_ns=100;Pose T_w_i;Matrix vel_w_i,bias_gyro,bias_accel;};
// Exact selection semantics of imu_types.h getState(): inactive cached current
// state is not returned when !linearized. These are authored stubs, not Basalt.
struct StateWithLin {
 bool linearized=false;Matrix delta;State linearized_state,private_current_cache;
 bool isLinearized()const{return linearized;}const Matrix&getDelta()const{return delta;}
 const State&getStateLin()const{return linearized_state;}
 const State&getState()const{return linearized?private_current_cache:linearized_state;}
};
struct PoseWithLin {
 bool linearized=false;Matrix delta;Pose linearized_pose,private_current_cache;
 bool isLinearized()const{return linearized;}int64_t getT_ns()const{return 50;}
 const Matrix&getDelta()const{return delta;}const Pose&getPoseLin()const{return linearized_pose;}
 const Pose&getPose()const{return linearized?private_current_cache:linearized_pose;}
};
struct TimeCam {int64_t frame_id=0;uint32_t cam_id=0;bool operator<(const TimeCam&o)const{return frame_id<o.frame_id||(frame_id==o.frame_id&&cam_id<o.cam_id);}};
struct Landmark {Matrix direction;double inv_dist=1;TimeCam host_kf_id;std::map<TimeCam,Matrix>obs;};
struct Database {
 std::map<uint64_t,Landmark> landmarks;unsigned private_reverse_index_revision=0;
 size_t numLandmarks()const{return landmarks.size();}const auto&getLandmarks()const{return landmarks;}
 const Landmark&getLandmark(uint64_t id)const{return landmarks.at(id);}
};
int main(){
 unsigned checked=0;auto check=[&](bool v){assert(v);++checked;};
 Snapshot a,b;a.put(0.0);b.put(-0.0);check(!a.equals(b));
 Snapshot bad;bad.put(std::numeric_limits<double>::infinity());check(!bad.complete);check(!bad.equals(bad));
 Snapshot saturated;for(size_t n=0;n<=Snapshot::cap/sizeof(uint64_t);++n)saturated.put(uint64_t(n));check(!saturated.complete);check(saturated.bytes.size()<=Snapshot::cap);
 std::map<int64_t,StateWithLin>states{{100,{}}};std::map<int64_t,PoseWithLin>poses{{50,{}}};Database db;db.landmarks.emplace(0,Landmark{});db.landmarks.at(0).obs.emplace(TimeCam{100,0},Matrix{});
 auto capture=[&](){return walkthu_continuity::capture(states,poses,db);};auto base=capture();check(base.complete);
 db.landmarks.at(0).inv_dist=2;check(!base.equals(capture()));db.landmarks.at(0).inv_dist=1;
 auto node=db.landmarks.extract(0);node.key()=1;db.landmarks.insert(std::move(node));check(!base.equals(capture()));auto zero=db.landmarks.extract(1);zero.key()=0;db.landmarks.insert(std::move(zero));check(base.equals(capture()));
 states.at(100).private_current_cache.bias_gyro.values[0]=123;check(base.equals(capture()));
 poses.at(50).private_current_cache.values[0]=456;check(base.equals(capture()));
 states.at(100).linearized=true;auto linearized=capture();states.at(100).private_current_cache.bias_gyro.values[0]=789;check(!linearized.equals(capture()));states.at(100).linearized=false;
 db.private_reverse_index_revision++;check(base.equals(capture()));
 // Actual optimizer lambda/lambda_vee/marg/IMU members are not capture arguments.
 struct PrivateSolverHistory {double lambda=1,lambda_vee=2;unsigned prior_revision=0;} history;
 history.lambda*=history.lambda_vee;history.lambda_vee*=2;history.prior_revision++;check(base.equals(capture()));check(history.lambda_vee==4);
 db.landmarks.at(0).obs.begin()->second.values[0]=1;check(!base.equals(capture()));db.landmarks.at(0).obs.begin()->second.values[0]=0;
 auto initialize=[](Engine&e,int64_t world_target=100){e.observe(1,-1,1,-1,true,true,0);e.observe(1,world_target,2,-1,true,true,0);};
 auto empty_frame=[](Engine&e,int64_t target=100){e.observe(1,target,3,-1,true,true,0);e.observe(1,target,7,-1,true,true,0);};
 Engine warm(1);initialize(warm);empty_frame(warm);check(warm.certificate(100,false,0,0));warm.retire();check(!warm.certificate(100,false,0,0));
 Engine incomplete(1);incomplete.observe(1,-1,1,-1,false,true,0);check(incomplete.broken);
 Engine stale(1);initialize(stale);stale.observe(2,100,3,-1,true,true,0);check(stale.broken);
 Engine missing(1);missing.observe(1,100,3,-1,true,true,0);check(missing.broken);
 Engine restore(1);initialize(restore);restore.observe(1,100,3,-1,true,true,0);restore.observe(1,100,4,0,true,true,64);restore.observe(1,100,6,0,true,false,64);restore.observe(1,100,7,-1,true,true,0);check(!restore.certificate(100,true,1,1));
 Engine pending(1);initialize(pending);pending.observe(1,100,3,-1,true,true,0);pending.observe(1,100,4,0,true,true,64);pending.observe(1,100,7,-1,true,true,0);check(pending.broken);
 Engine duplicate(1);initialize(duplicate);empty_frame(duplicate);duplicate.observe(1,100,3,-1,true,true,0);check(duplicate.broken);
 // Falsifiable limitation: core stores world count but not world-establishment
 // target. The pinned real hook emits event2/event3 for the same first frame;
 // these fabricated out-of-order callbacks cannot come from that inspected path.
 Engine temporal_scope(1);initialize(temporal_scope,200);empty_frame(temporal_scope,100);check(temporal_scope.certificate(100,false,0,0));
 std::cout<<"{\"authored_actual_header_assertions\":"<<checked<<",\"private_cache_and_history_omissions_demonstrated\":true,\"world_event_time_not_recorded_demonstrated\":true,\"estimator_or_WASM_executed\":false,\"hardware_qualified\":false}\n";
}
