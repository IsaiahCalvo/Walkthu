// Original Walkthu candidate driver; no truth loader or analytic motion function.
#include "common.h"
#include "bridge.h"
#include <basalt/vi_estimator/sqrt_keypoint_vio.h>
#include <tbb/global_control.h>
#include <atomic>
#include <chrono>
#include <iostream>
#include <filesystem>
#include <map>
#include <mutex>
#include <set>
#include <thread>
using Json=nlohmann::json;
int64_t steadyNs(){return std::chrono::duration_cast<std::chrono::nanoseconds>(std::chrono::steady_clock::now().time_since_epoch()).count();}
struct Emission {int64_t consumed,steady;int revision;};
std::mutex observerMutex;
std::map<int64_t,Emission> emissions;
thread_local int64_t lastConsumed=-1;
extern "C" void walkthu_basalt_raw_imu(int64_t sourceTime){lastConsumed=std::max(lastConsumed,sourceTime);}
extern "C" void walkthu_basalt_emit(int64_t target){
 std::lock_guard<std::mutex> lock(observerMutex);
 const auto prior=emissions.find(target);const int revision=prior==emissions.end()?0:prior->second.revision+1;
 emissions[target]={lastConsumed,steadyNs(),revision};
}
struct Support {int count=0,shared=0;double area=0;bool sourceValid=true,lost=false;std::string capture;};
Eigen::Vector3d vector3(const Json& row){
 if(!row.is_array()||row.size()!=3)throw std::runtime_error("Invalid IMU vector");
 Eigen::Vector3d value(row.at(0).get<double>(),row.at(1).get<double>(),row.at(2).get<double>());
 if(!value.allFinite())throw std::runtime_error("Nonfinite IMU vector");return value;
}
int main(int argc,char**argv){
 if(argc!=5)return 2;
 tbb::global_control concurrency(tbb::global_control::max_allowed_parallelism,1);
 std::ifstream input(argv[1]);if(!input)throw std::runtime_error("Missing event input");
 if(std::filesystem::file_size(argv[1])>16*1024*1024)throw std::runtime_error("Bounded authored event input exceeded");
 std::string line;std::getline(input,line);if(line.size()>4096)throw std::runtime_error("Bounded metadata exceeded");const Json metadata=Json::parse(line);
 const std::string observerSession=metadata.at("observer_session_id");
 if(observerSession.empty()||observerSession.size()>128)throw std::runtime_error("Missing bounded observer session epoch");
 if(metadata.at("source_clock")!="authored-shared-nanoseconds"||metadata.at("qualification")!="authored-simulation-only")throw std::runtime_error("Unqualified source contract");
 const std::string mode=metadata.at("mode");if(mode!="mono"&&mode!="stereo")throw std::runtime_error("Unknown authored camera mode");auto calibration=loadCalibration(argv[2],mode=="mono");
 std::vector<Json> packets;std::map<int64_t,Support> supports;
 std::set<std::pair<size_t,size_t>> previousIds;
 std::set<std::string> captures;int64_t imuTime=-1,cameraTime=-1,eventTime=-1;bool sourceValid=true,everSupported=false,supportLost=false;
 int imuCount=0,cameraCount=0;
 while(std::getline(input,line)){
  if(line.empty())continue;if(line.size()>128*1024||packets.size()>=3000)throw std::runtime_error("Bounded authored row input exceeded");auto row=Json::parse(line);
  if(!row.at("t_ns").is_number_integer()||(row.at("t_ns").is_number_unsigned()&&row.at("t_ns").get<uint64_t>()>INT64_MAX))throw std::runtime_error("Source timestamp must be exact signed ns integer");
  const int64_t t=row.at("t_ns").get<int64_t>();
  if(t<0||t<=eventTime)throw std::runtime_error("Nonmonotonic source event time");eventTime=t;
  if(row.at("type")=="imu"){
   if(t<=imuTime)throw std::runtime_error("Backwards IMU");imuTime=t;vector3(row.at("accel"));vector3(row.at("gyro"));++imuCount;
  }else if(row.at("type")=="camera"){
   Support support;support.capture=row.at("capture_id").get<std::string>();
   if(support.capture.empty()||support.capture.size()>128)throw std::runtime_error("Invalid authored capture identity");
   if(t<=cameraTime||(cameraTime>=0&&t-cameraTime>100000000)||!captures.insert(support.capture).second)sourceValid=false;
   cameraTime=t;std::set<std::pair<size_t,size_t>> currentIds;
   if(row.at("observations").size()!=calibration.intrinsics.size())throw std::runtime_error("Camera cardinality");
   for(size_t camera=0;camera<calibration.intrinsics.size();++camera){
    double minx=1e20,miny=1e20,maxx=-1e20,maxy=-1e20;
    if(row.at("observations").at(camera).size()>512)throw std::runtime_error("Bounded observation keys exceeded");
    for(const auto& point:row.at("observations").at(camera)){
     if(!point.is_array()||point.size()!=3||!point.at(0).is_number_integer()||(point.at(0).is_number_unsigned()&&point.at(0).get<uint64_t>()>INT32_MAX)||(!point.at(0).is_number_unsigned()&&(point.at(0).get<int64_t>()<0||point.at(0).get<int64_t>()>INT32_MAX)))throw std::runtime_error("Invalid exact internal graph ID");
     const size_t id=point.at(0).get<size_t>();const double x=point.at(1).get<double>(),y=point.at(2).get<double>();
     if(id>INT32_MAX)throw std::runtime_error("ID exceeds original signed internal graph range");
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
  packets.push_back(std::move(row));
 }
 basalt::VioConfig config;config.load(argv[3]);config.vio_debug=false;config.vio_extended_logging=false;config.vio_enforce_realtime=false;
 auto vio=std::make_shared<basalt::SqrtKeypointVioEstimator<double>>(Eigen::Vector3d(0,0,-9.81),calibration,config);
 if(!walkthu_observer::collector().start(vio.get()))throw std::runtime_error("Observer instance registration failed");
 tbb::concurrent_bounded_queue<basalt::PoseVelBiasState<double>::Ptr> outputs;vio->out_state_queue=&outputs;
 std::ofstream output(argv[4]);if(!output)throw std::runtime_error("Output unavailable");
 std::atomic<int> outputCount=0,eligibleCount=0;
 std::thread receiver([&]{while(true){
  basalt::PoseVelBiasState<double>::Ptr state;outputs.pop(state);const int64_t receipt=steadyNs();if(!state)break;
  const int64_t target=state->t_ns;Emission emission{-1,-1,-1};
  {std::lock_guard<std::mutex> lock(observerMutex);auto found=emissions.find(target);if(found!=emissions.end())emission=found->second;}
  const auto support=supports.at(target);const bool finite=state->T_w_i.matrix().allFinite();
  const bool clock=emission.consumed>=target&&emission.consumed-target<=10000000&&emission.revision==0&&receipt>=emission.steady&&emission.steady>=0;
  const bool eligible=finite&&clock&&support.sourceValid&&!support.lost&&support.count>=30&&support.shared>=30&&support.area>=.05;
  const auto q=state->T_w_i.unit_quaternion();const auto p=state->T_w_i.translation();
  Json record{{"target_ns",target},{"consumed_imu_ns",emission.consumed},{"emission_steady_ns",emission.steady},{"receipt_steady_ns",receipt},{"revision",emission.revision},{"capture_id",support.capture},{"source_clock",metadata.at("source_clock")},{"clock_epoch",metadata.at("clock_epoch")},{"frame_epoch",metadata.at("frame_epoch")},{"frame","Basalt-local-world-from-IMU-body-T_world_imu"},{"units","m"},{"sensor_to_host_mapping",nullptr},{"native_build",nullptr},{"physical_up_qualification",nullptr},{"support_count",support.count},{"persistent_ids",support.shared},{"pixel_bbox_area_ratio",support.area},{"source_valid",support.sourceValid},{"support_lost",support.lost},{"synthetic_support_eligible",eligible},{"native_qualified_position",false},{"finite",finite}};
  if(finite){record["position"]=Json::array({p.x(),p.y(),p.z()});record["quaternion_wxyz"]=Json::array({q.w(),q.x(),q.y(),q.z()});}else{record["position"]=nullptr;record["quaternion_wxyz"]=nullptr;}
  record["observer_session_id"]=observerSession;
  record["source_support_observer"]=walkthu_observer::collector().take(vio.get(),target);
  output<<record.dump()<<'\n';++outputCount;if(eligible)++eligibleCount;
 }});
 vio->initialize(Eigen::Vector3d::Zero(),Eigen::Vector3d::Zero());
 for(const auto& row:packets){
  if(row.at("type")=="imu"){
   auto data=std::make_shared<basalt::ImuData<double>>();data->t_ns=row.at("t_ns");data->accel=vector3(row.at("accel"));data->gyro=vector3(row.at("gyro"));vio->imu_data_queue.push(data);
  }else{
   auto data=std::make_shared<basalt::OpticalFlowResult>();data->t_ns=row.at("t_ns");data->observations.resize(calibration.intrinsics.size());data->pyramid_levels.resize(calibration.intrinsics.size());
   for(size_t camera=0;camera<calibration.intrinsics.size();++camera)for(const auto& point:row.at("observations").at(camera)){
    const size_t id=point.at(0);Eigen::AffineCompact2f affine=Eigen::AffineCompact2f::Identity();affine.translation()=Eigen::Vector2f(point.at(1).get<float>(),point.at(2).get<float>());data->observations[camera][id]=affine;data->pyramid_levels[camera][id]=0;
   }
   vio->vision_data_queue.push(data);
  }
 }
 vio->vision_data_queue.push(nullptr);vio->imu_data_queue.push(nullptr);vio->maybe_join();vio->drain_input_queues();receiver.join();
 const bool retired=walkthu_observer::collector().retire(vio.get());
 std::cout<<Json{{"observer_callback_faults",walkthu_observer::callbackFaults()},{"observer_instance_retired",retired},{"observer_geometric_verification_available",false},{"mode",mode},{"imu_events",imuCount},{"camera_events",cameraCount},{"outputs",outputCount.load()},{"synthetic_support_eligible",eligibleCount.load()},{"native_qualified_positions",0},{"ground_truth_read",false}}.dump()<<'\n';
 return walkthu_observer::callbackFaults()==0&&retired?0:3;
}
