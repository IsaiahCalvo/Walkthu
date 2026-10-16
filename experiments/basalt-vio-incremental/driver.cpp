// Original Walkthu candidate driver; no truth loader or analytic motion function.
#include "common.h"
#include <basalt/vi_estimator/sqrt_keypoint_vio.h>
#include <tbb/global_control.h>
#include <chrono>
#include <iostream>
#include <map>
#include <set>
#include <deque>
#include <limits>
using Json=nlohmann::json;
int64_t steadyNs(){return std::chrono::duration_cast<std::chrono::nanoseconds>(std::chrono::steady_clock::now().time_since_epoch()).count();}
struct Emission {int64_t consumed,steady;int revision;};
std::map<int64_t,Emission> emissions;
thread_local int64_t lastConsumed=-1;
extern "C" void walkthu_basalt_raw_imu(int64_t sourceTime){lastConsumed=std::max(lastConsumed,sourceTime);}
extern "C" void walkthu_basalt_emit(int64_t target){
 const auto prior=emissions.find(target);const int revision=prior==emissions.end()?0:prior->second.revision+1;
 emissions[target]={lastConsumed,steadyNs(),revision};
}
struct Support {int count=0,shared=0;double area=0;bool sourceValid=true,lost=false;std::string capture;};
Eigen::Vector3d vector3(const Json& row){
 if(!row.is_array()||row.size()!=3)throw std::runtime_error("Invalid IMU vector");
 Eigen::Vector3d value(row.at(0).get<double>(),row.at(1).get<double>(),row.at(2).get<double>());
 if(!value.allFinite())throw std::runtime_error("Nonfinite IMU vector");return value;
}
int64_t exactNs(const Json& value){
 if(!value.is_number_integer()||value.is_number_float()||value<0||value>uint64_t(std::numeric_limits<int64_t>::max()))throw std::runtime_error("Invalid exact source clock");
 return value.get<int64_t>();
}
size_t exactId(const Json& value){
 if(!value.is_number_integer()||value.is_number_float()||value<0||value>2147483647)throw std::runtime_error("Invalid exact feature ID");
 return value.get<size_t>();
}
int main(int argc,char**argv){
 if(argc!=5)return 2;
 tbb::global_control concurrency(tbb::global_control::max_allowed_parallelism,1);
 std::ifstream input(argv[1]);if(!input)throw std::runtime_error("Missing event input");
 std::string line;std::getline(input,line);const Json metadata=Json::parse(line);
 if(metadata.at("source_clock")!="authored-shared-nanoseconds"||metadata.at("qualification")!="authored-simulation-only")throw std::runtime_error("Unqualified source contract");
 const std::string mode=metadata.at("mode");auto calibration=loadCalibration(argv[2],mode=="mono");
 std::map<int64_t,Support> supports;
 basalt::VioConfig config;config.load(argv[3]);config.vio_debug=false;config.vio_extended_logging=false;config.vio_enforce_realtime=false;
 using Estimator=basalt::SqrtKeypointVioEstimator<double>;
 tbb::concurrent_bounded_queue<basalt::PoseVelBiasState<double>::Ptr> outputs;outputs.set_capacity(16);
 auto vio=std::make_shared<Estimator>(Eigen::Vector3d(0,0,-9.81),calibration,config);vio->out_state_queue=&outputs;
 vio->initialize(Eigen::Vector3d::Zero(),Eigen::Vector3d::Zero());
 std::ofstream output(argv[4]);if(!output)throw std::runtime_error("Output unavailable");
 int outputCount=0,eligibleCount=0,waitingProbes=0,duplicateImu=0,duplicateCamera=0;bool diagnosticLost=false;
 std::deque<basalt::OpticalFlowResult::Ptr> pending;
 std::set<std::pair<size_t,size_t>> previousIds;
 std::set<std::string> captures;int64_t imuTime=-1,cameraTime=-1,eventTime=-1;bool sourceValid=true,everSupported=false,supportLost=false;
 int imuCount=0,cameraCount=0;
 while(std::getline(input,line)){
  if(line.empty())continue;auto row=Json::parse(line);const int64_t t=exactNs(row.at("t_ns"));
  if(t<0||t<=eventTime)throw std::runtime_error("Nonmonotonic source event time");eventTime=t;
  if(row.at("type")=="imu"){
   if(t<=imuTime)throw std::runtime_error("Backwards IMU");imuTime=t;vector3(row.at("accel"));vector3(row.at("gyro"));++imuCount;
  }else if(row.at("type")=="camera"){
   Support support;support.capture=row.at("capture_id").get<std::string>();
   if(t<=cameraTime||(cameraTime>=0&&t-cameraTime>100000000)||!captures.insert(support.capture).second)sourceValid=false;
   cameraTime=t;std::set<std::pair<size_t,size_t>> currentIds;
   if(!row.at("observations").is_array()||row.at("observations").size()!=calibration.intrinsics.size()||row.at("observations").size()>2)throw std::runtime_error("Camera cardinality");
   for(size_t camera=0;camera<calibration.intrinsics.size();++camera){
    if(!row.at("observations").at(camera).is_array()||row.at("observations").at(camera).size()>512)throw std::runtime_error("Observation capacity");
    double minx=1e20,miny=1e20,maxx=-1e20,maxy=-1e20;
    for(const auto& point:row.at("observations").at(camera)){
     if(!point.is_array()||point.size()!=3)throw std::runtime_error("Invalid feature tuple");
     const size_t id=exactId(point.at(0));const double x=point.at(1).get<double>(),y=point.at(2).get<double>();
     if(!std::isfinite(x)||!std::isfinite(y)||x<0||y<0||x>=calibration.resolution[camera].x()||y>=calibration.resolution[camera].y()||!currentIds.insert({camera,id}).second)throw std::runtime_error("Invalid feature input");
     minx=std::min(minx,x);miny=std::min(miny,y);maxx=std::max(maxx,x);maxy=std::max(maxy,y);++support.count;
    }
    if(maxx>=minx&&maxy>=miny)support.area=std::max(support.area,(maxx-minx)*(maxy-miny)/double(calibration.resolution[camera].prod()));
   }
   for(const auto& id:currentIds)if(previousIds.count(id))++support.shared;
   const bool enough=support.count>=30&&support.shared>=30&&support.area>=.05;
   if(everSupported&&!enough)supportLost=true;if(enough)everSupported=true;
   support.sourceValid=sourceValid;support.lost=supportLost;supports.emplace(t,support);previousIds=std::move(currentIds);++cameraCount;
  }else throw std::runtime_error("Unknown source event");
  if(row.at("type")=="imu"){
   auto data=std::make_shared<basalt::ImuData<double>>();data->t_ns=t;data->accel=vector3(row.at("accel"));data->gyro=vector3(row.at("gyro"));
   auto rawSnapshot=std::make_shared<basalt::ImuData<double>>(*data);
   if(vio->ingestIncrementalImu(data)!=Estimator::InputStatus::Accepted)throw std::runtime_error("IMU ingress rejected");
   // Authored ownership probe: caller mutations must not touch queued raw data.
   data->accel.x()+=123;
   const auto before=lastConsumed;
   if(vio->ingestIncrementalImu(rawSnapshot)!=Estimator::InputStatus::Duplicate||before!=lastConsumed||!outputs.empty())throw std::runtime_error("Duplicate IMU changed state");
   ++duplicateImu;
  }else{
   auto data=std::make_shared<basalt::OpticalFlowResult>();data->t_ns=t;data->observations.resize(calibration.intrinsics.size());data->pyramid_levels.resize(calibration.intrinsics.size());
   for(size_t camera=0;camera<calibration.intrinsics.size();++camera)for(const auto& point:row.at("observations").at(camera)){
    const size_t id=exactId(point.at(0));Eigen::AffineCompact2f affine=Eigen::AffineCompact2f::Identity();affine.translation()=Eigen::Vector2f(point.at(1).get<float>(),point.at(2).get<float>());data->observations[camera][id]=affine;data->pyramid_levels[camera][id]=0;
   }
   for(int probe=0;probe<3;++probe){const auto before=lastConsumed;
    if(vio->pumpOneTarget(data)!=Estimator::PumpStatus::WaitingImu||before!=lastConsumed||!outputs.empty())throw std::runtime_error("No-data yield changed state");++waitingProbes;
   }
   if(pending.size()>=16)throw std::runtime_error("Pending target capacity exceeded");pending.push_back(data);
  }
  while(!pending.empty()){
   auto source=pending.front();const auto before=lastConsumed;const auto status=vio->pumpOneTarget(source);
   if(status==Estimator::PumpStatus::WaitingImu){if(before!=lastConsumed||!outputs.empty())throw std::runtime_error("Waiting consumed/emitted");break;}
   if(status!=Estimator::PumpStatus::Emitted)throw std::runtime_error("Target rejected");
   basalt::PoseVelBiasState<double>::Ptr state;
   if(!outputs.try_pop(state)||!state||!outputs.empty())throw std::runtime_error("Target must emit exactly one current state");
   const int64_t receipt=steadyNs();
  const int64_t target=state->t_ns;Emission emission{-1,-1,-1};
  {auto found=emissions.find(target);if(found!=emissions.end())emission=found->second;}
  const auto support=supports.at(target);const bool finite=state->T_w_i.matrix().allFinite();
  const bool clock=emission.consumed>=target&&emission.consumed-target<=10000000&&emission.revision==0&&receipt>=emission.steady&&emission.steady>=0;
  if(!finite||!clock)diagnosticLost=true;
  const bool eligible=!diagnosticLost&&finite&&clock&&support.sourceValid&&!support.lost&&support.count>=30&&support.shared>=30&&support.area>=.05;
  const auto q=state->T_w_i.unit_quaternion();const auto p=state->T_w_i.translation();
  Json record{{"target_ns",target},{"consumed_imu_ns",emission.consumed},{"emission_steady_ns",emission.steady},{"receipt_steady_ns",receipt},{"revision",emission.revision},{"capture_id",support.capture},{"source_clock",metadata.at("source_clock")},{"clock_epoch",metadata.at("clock_epoch")},{"frame_epoch",metadata.at("frame_epoch")},{"frame","Basalt-local-world-from-IMU-body-T_world_imu"},{"units","m"},{"sensor_to_host_mapping",nullptr},{"native_build",nullptr},{"physical_up_qualification",nullptr},{"support_count",support.count},{"persistent_ids",support.shared},{"pixel_bbox_area_ratio",support.area},{"source_valid",support.sourceValid},{"support_lost",support.lost||diagnosticLost},{"synthetic_support_eligible",eligible},{"native_qualified_position",false},{"finite",finite}};
  if(finite){record["position"]=Json::array({p.x(),p.y(),p.z()});record["quaternion_wxyz"]=Json::array({q.w(),q.x(),q.y(),q.z()});}else{record["position"]=nullptr;record["quaternion_wxyz"]=nullptr;}
  record["diagnostic_loss_latched"]=diagnosticLost;record["ingested_imu_ns"]=imuTime;record["delivery_mode"]="one-target-pump";
  output<<record.dump()<<'\n';++outputCount;if(eligible)++eligibleCount;

   // Result mutation cannot affect the retained optimizer state.
   state->T_w_i.translation().x()+=1000;
   auto snapshot=std::make_shared<basalt::OpticalFlowResult>(*source);
   for(auto& camera:source->observations)for(auto& point:camera)point.second.translation().x()+=123;
   const auto consumed=lastConsumed;
   if(vio->pumpOneTarget(snapshot)!=Estimator::PumpStatus::Duplicate||lastConsumed!=consumed||!outputs.empty())throw std::runtime_error("Duplicate camera changed state");++duplicateCamera;
   pending.pop_front();
  }
 }
 if(!pending.empty())throw std::runtime_error("EOF missing strict IMU lookahead");
 vio->finishIncremental();basalt::PoseVelBiasState<double>::Ptr end;
 if(!outputs.try_pop(end)||end||!outputs.empty())throw std::runtime_error("EOF sentinel mismatch");
 vio->finishIncremental();if(!outputs.empty())throw std::runtime_error("Repeated EOF emitted");
 auto after=std::make_shared<basalt::ImuData<double>>();after->t_ns=imuTime+1;after->accel.setZero();after->gyro.setZero();
 if(vio->ingestIncrementalImu(after)!=Estimator::InputStatus::Closed)throw std::runtime_error("EOF accepted input");
 std::cout<<Json{{"mode",mode},{"imu_events",imuCount},{"camera_events",cameraCount},{"outputs",outputCount},{"synthetic_support_eligible",eligibleCount},{"native_qualified_positions",0},{"ground_truth_read",false},{"waiting_probes",waitingProbes},{"duplicate_imu_probes",duplicateImu},{"duplicate_camera_probes",duplicateCamera}}.dump()<<'\n';
}
