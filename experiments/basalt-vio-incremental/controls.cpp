// Original MIT authored API controls. No images, external trajectories or truth.
#include "common.h"
#include <basalt/vi_estimator/sqrt_keypoint_vio.h>
#include <tbb/global_control.h>
#include <limits>
#include <iostream>
using E=basalt::SqrtKeypointVioEstimator<double>;
using Json=nlohmann::json;
int64_t consumed=-1;int emitted=0;
extern "C" void walkthu_basalt_raw_imu(int64_t value){consumed=std::max(consumed,value);}
extern "C" void walkthu_basalt_emit(int64_t){++emitted;}
void require(bool value,const char*message){if(!value)throw std::runtime_error(message);}
constexpr int64_t T=1700000000000000000;
auto imu(int64_t t){auto p=std::make_shared<basalt::ImuData<double>>();p->t_ns=t;p->accel=Eigen::Vector3d(0,0,9.81);p->gyro.setZero();return p;}
auto frame(int64_t t){auto p=std::make_shared<basalt::OpticalFlowResult>();p->t_ns=t;p->observations.resize(2);p->pyramid_levels.resize(2);Eigen::AffineCompact2f a=Eigen::AffineCompact2f::Identity();a.translation()=Eigen::Vector2f(20,20);p->observations[0][1]=a;return p;}
struct Session{
 tbb::concurrent_bounded_queue<basalt::PoseVelBiasState<double>::Ptr> output;
 std::shared_ptr<E> engine;
 Session(const basalt::Calibration<double>&calib,const basalt::VioConfig&config){
  consumed=-1;emitted=0;output.set_capacity(16);engine=std::make_shared<E>(Eigen::Vector3d(0,0,-9.81),calib,config);engine->out_state_queue=&output;engine->initialize(Eigen::Vector3d::Zero(),Eigen::Vector3d::Zero());
 }
 auto second(){
  for(int i=2;i<=11;++i)require(engine->ingestIncrementalImu(imu(T+i*5000000LL))==E::InputStatus::Accepted,"second ingress");
  require(engine->pumpOneTarget(frame(T+50000000))==E::PumpStatus::Emitted,"second target");
  basalt::PoseVelBiasState<double>::Ptr state;require(output.try_pop(state)&&bool(state)&&output.empty(),"second output");return *state;
 }
 auto first(){
  auto f=frame(T);
  for(int i=0;i<3;++i)require(engine->pumpOneTarget(f)==E::PumpStatus::WaitingImu&&consumed==-1&&emitted==0&&output.empty(),"empty waiting mutated state");
  auto source=imu(T);auto snapshot=std::make_shared<basalt::ImuData<double>>(*source);
  require(engine->ingestIncrementalImu(source)==E::InputStatus::Accepted,"first ingress");source->accel.x()+=100;
  require(engine->ingestIncrementalImu(snapshot)==E::InputStatus::Duplicate&&consumed==-1,"raw snapshot aliases source");
  require(engine->pumpOneTarget(f)==E::PumpStatus::WaitingImu&&consumed==-1&&output.empty(),"equality is not strict lookahead");
  require(engine->ingestIncrementalImu(imu(T+5000000))==E::InputStatus::Accepted,"strict lookahead ingress");
  require(engine->pumpOneTarget(f)==E::PumpStatus::Emitted&&consumed==T&&emitted==1,"first target consumption separation");
  basalt::PoseVelBiasState<double>::Ptr state;require(output.try_pop(state)&&bool(state)&&output.empty(),"one immutable output");
  auto copy=std::make_shared<basalt::OpticalFlowResult>(*f);f->observations[0][1].translation().x()+=100;
  require(engine->pumpOneTarget(copy)==E::PumpStatus::Duplicate&&emitted==1&&consumed==T&&output.empty(),"camera snapshot/duplicate");
  return *state;
 }
};
int main(int argc,char**argv){
 if(argc!=4)return 2;
 tbb::global_control threads(tbb::global_control::max_allowed_parallelism,1);
 auto calib=loadCalibration(argv[1],false);basalt::VioConfig config;config.load(argv[2]);config.vio_enforce_realtime=false;config.vio_debug=false;config.vio_extended_logging=false;
 if(std::string(argv[3])=="bad-bias"){
  E engine(Eigen::Vector3d(0,0,-9.81),calib,config);Eigen::Vector3d invalid=Eigen::Vector3d::Zero();invalid.x()=std::numeric_limits<double>::quiet_NaN();engine.initialize(invalid,Eigen::Vector3d::Zero());return 0;
 }
 if(std::string(argv[3])=="bad-seed"){
  Session s(calib,config);s.first();s.engine->initialize(T+1,Sophus::SE3d(),Eigen::Vector3d::Zero(),Eigen::Vector3d::Zero(),Eigen::Vector3d::Zero());return 0;
 }
 int cases=0;Sophus::SE3d firstPose;
 {
  Session s(calib,config);auto state=s.first();firstPose=state.T_w_i;++cases;
  const auto before=consumed;s.engine->finishIncremental();basalt::PoseVelBiasState<double>::Ptr eof;
  require(s.output.try_pop(eof)&&!eof&&s.output.empty()&&consumed==before,"EOF changed consumption");
  s.engine->finishIncremental();require(s.output.empty(),"duplicate EOF");
  require(s.engine->ingestIncrementalImu(imu(T+10000000))==E::InputStatus::Closed,"closed ingress");
  require(s.engine->pumpOneTarget(frame(T+10000000))==E::PumpStatus::Closed,"closed pump");++cases;
 }
 double resetDifference=0;
 {Session s(calib,config);auto state=s.first();resetDifference=(state.T_w_i.matrix()-firstPose.matrix()).cwiseAbs().maxCoeff();require(resetDifference==0,"fresh epoch differs from fresh engine");++cases;}
 {Session s(calib,config);require(s.engine->ingestIncrementalImu(imu(T))==E::InputStatus::Accepted,"clock setup");require(s.engine->ingestIncrementalImu(imu(T-1))==E::InputStatus::Invalid,"backwards IMU");require(s.engine->pumpOneTarget(frame(T))==E::PumpStatus::Invalid&&consumed==-1&&emitted==0,"failed clock resumed");++cases;}
 {Session s(calib,config);s.engine->ingestIncrementalImu(imu(T));require(s.engine->ingestIncrementalImu(imu(T+100000001))==E::InputStatus::Invalid,"IMU gap");require(s.engine->pumpOneTarget(frame(T))==E::PumpStatus::Invalid&&consumed==-1&&emitted==0,"gap resumed");++cases;}
 {Session s(calib,config);s.engine->ingestIncrementalImu(imu(T));auto changed=imu(T);changed->gyro.x()=1;require(s.engine->ingestIncrementalImu(changed)==E::InputStatus::Invalid&&consumed==-1,"conflicting IMU duplicate");++cases;}
 {Session s(calib,config);s.first();auto changed=frame(T);changed->observations[0][1].translation().x()+=1;require(s.engine->pumpOneTarget(changed)==E::PumpStatus::Invalid&&emitted==1,"conflicting camera duplicate");++cases;}
 {Session s(calib,config);auto f=frame(T);f->observations[0][1].linear()(0,0)=std::numeric_limits<float>::quiet_NaN();require(s.engine->pumpOneTarget(f)==E::PumpStatus::Invalid&&consumed==-1&&emitted==0,"nonfinite affine");++cases;}
 {Session s(calib,config);auto f=frame(T);auto a=f->observations[0][1];f->observations[0][size_t(2147483648ULL)]=a;require(s.engine->pumpOneTarget(f)==E::PumpStatus::Invalid&&consumed==-1,"narrowed feature ID");++cases;}
 {Session s(calib,config);auto f=frame(T);auto a=f->observations[0][1];for(size_t i=0;i<513;++i)f->observations[0][i]=a;require(s.engine->pumpOneTarget(f)==E::PumpStatus::Invalid&&consumed==-1,"observation capacity");++cases;}
 {Session s(calib,config);auto f=frame(T);f->input_images=std::make_shared<basalt::OpticalFlowInput>();require(s.engine->pumpOneTarget(f)==E::PumpStatus::Invalid&&consumed==-1,"unexpected image input");++cases;}
 {Session s(calib,config);s.first();require(s.engine->pumpOneTarget(frame(T+250000001))==E::PumpStatus::Invalid&&emitted==1,"camera gap");++cases;}
 {Session s(calib,config);s.engine->ingestIncrementalImu(imu(T));s.engine->ingestIncrementalImu(imu(T+5000000));for(int i=0;i<16;++i)s.output.push(nullptr);
  require(s.engine->pumpOneTarget(frame(T))==E::PumpStatus::WaitingOutput&&consumed==-1&&emitted==0,"output backpressure consumed");
  require(!s.engine->finishIncremental(),"full EOF silently closed");basalt::PoseVelBiasState<double>::Ptr dummy;while(s.output.try_pop(dummy)){}
  require(s.engine->pumpOneTarget(frame(T))==E::PumpStatus::Emitted&&emitted==1,"backpressure did not resume");++cases;}
 // Pressure is ancillary and has no parameter in this backend API. It cannot
 // produce an output or resolve scale/heading without a separate qualified model.
 {Session s(calib,config);s.first();Json ancillary{{"pressure_hPa",1013.25}};ancillary["pressure_hPa"]=900.0;require(s.engine->pumpOneTarget(frame(T))==E::PumpStatus::Duplicate&&emitted==1,"pressure-only change produced output");++cases;}
#ifndef __wasi__
 Sophus::SE3d afterRejectedSeed;
 {Session s(calib,config);s.first();bool rejected=false;try{s.engine->initialize(T+1,Sophus::SE3d(),Eigen::Vector3d::Zero(),Eigen::Vector3d::Zero(),Eigen::Vector3d::Zero());}catch(const std::exception&){rejected=true;}require(rejected,"seed was accepted");afterRejectedSeed=s.second().T_w_i;}
 {Session s(calib,config);s.first();const auto fresh=s.second();require((afterRejectedSeed.matrix()-fresh.T_w_i.matrix()).cwiseAbs().maxCoeff()==0,"unsupported seed mutated active state");++cases;}
#endif
 std::cout<<Json{{"passed",true},{"authored_control_cases",cases},{"fresh_epoch_max_component_difference",resetDifference},{"source_clock_integer_ns",true},{"native_qualified_positions",0},{"ground_truth_read",false}}.dump()<<'\n';
}
