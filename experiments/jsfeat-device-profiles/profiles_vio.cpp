// MIT: original Walkthu loader/consumer only; unchanged upstream algorithms retain BSD3.
#include "../basalt-runtime/authored/common.h"
#include <basalt/vi_estimator/sqrt_keypoint_vio.h>
#include <tbb/global_control.h>
#include <algorithm>
#include <iostream>
#include <vector>
#include <atomic>
#include <chrono>
#include <filesystem>
#include <map>
#include <mutex>
#include <set>
#include <sstream>
#include <thread>
using Json=nlohmann::json;
using Path=std::filesystem::path;
int64_t steadyNs(){return std::chrono::duration_cast<std::chrono::nanoseconds>(std::chrono::steady_clock::now().time_since_epoch()).count();}
struct Emission {int64_t consumed=-1,host=-1,maxGap=0;int revision=-1;};
thread_local int64_t consumed=-1,maxGap=0;
std::mutex mutex;
std::map<int64_t,Emission> emissions;
extern "C" void walkthu_basalt_raw_imu(int64_t time){if(consumed>=0)maxGap=std::max(maxGap,time-consumed);consumed=std::max(consumed,time);}
extern "C" void walkthu_basalt_emit(int64_t target){std::lock_guard<std::mutex> lock(mutex);auto& row=emissions[target];row={consumed,steadyNs(),maxGap,row.revision+1};}
struct Camera {int64_t time;std::string file;size_t index;};
struct Imu {int64_t time;Eigen::Vector3d gyro,accel;};
struct Input {size_t index;bool valid,repeat,empty;};
struct Support {int count=0,shared=0;double area=0;bool valid=false,lost=false;size_t index=0;int64_t adapterRead=-1;};
std::vector<std::string> split(const std::string& line){std::vector<std::string> result;std::stringstream s(line);std::string v;while(std::getline(s,v,','))result.push_back(v);return result;}
int64_t clockNs(const std::string& value){size_t read=0;const auto time=std::stoll(value,&read);if(read!=value.size()||time<0)throw std::runtime_error("Invalid source nanoseconds");return time;}
std::vector<Camera> cameraIndex(const Path& path){
 std::ifstream file(path);if(!file)throw std::runtime_error("Missing camera index");std::string line;std::vector<Camera> rows;
 while(std::getline(file,line)){if(line.empty()||line[0]=='#')continue;if(line.back()=='\r')line.pop_back();const auto values=split(line);if(values.size()!=2)throw std::runtime_error("Invalid camera row");const auto time=clockNs(values[0]);const Path name(values[1]);if(name.is_absolute()||name.has_parent_path()||name.extension()!=".png"||(!rows.empty()&&time<=rows.back().time))throw std::runtime_error("Unsafe/nonmonotonic camera source");rows.push_back({time,values[1],rows.size()});if(rows.size()>20000)throw std::runtime_error("Camera index cap");}
 return rows;
}
std::vector<Imu> imuIndex(const Path& path){
 std::ifstream file(path);if(!file)throw std::runtime_error("Missing IMU index");std::string line;std::vector<Imu> rows;
 while(std::getline(file,line)){if(line.empty()||line[0]=='#')continue;if(line.back()=='\r')line.pop_back();const auto values=split(line);if(values.size()!=7)throw std::runtime_error("Invalid IMU row");const auto time=clockNs(values[0]);if(!rows.empty()&&time<=rows.back().time)throw std::runtime_error("Nonmonotonic IMU source");Imu row;row.time=time;for(int i=0;i<3;++i){size_t read=0;row.gyro[i]=std::stod(values[1+i],&read);if(read!=values[1+i].size())throw std::runtime_error("Invalid gyro");row.accel[i]=std::stod(values[4+i],&read);if(read!=values[4+i].size())throw std::runtime_error("Invalid acceleration");}if(!row.gyro.allFinite()||!row.accel.allFinite())throw std::runtime_error("Nonfinite IMU");rows.push_back(row);if(rows.size()>500000)throw std::runtime_error("IMU index cap");}
 return rows;
}
bool declaredDimensions(int width,int height){return (width==160&&height==120)||(width==320&&height==240)||(width==512&&height==384)||(width==512&&height==512);}
basalt::Calibration<double> calibration(const std::string& path,int width,int height){
 if(!declaredDimensions(width,height))throw std::runtime_error("Undeclared dimensions");auto result=loadCalibration(path,true);
 result.calib_accel_bias.getParam().setZero();result.calib_gyro_bias.getParam().setZero();
 for(size_t i=0;i<result.intrinsics.size();++i){auto& camera=result.intrinsics[i];if(camera.getName()!="ds"||camera.getN()!=6)throw std::runtime_error("Unexpected camera model");auto old=camera.getParam();auto value=old;value[0]*=width/512.;value[1]*=height/512.;value[2]=(old[2]+.5)*width/512.-.5;value[3]=(old[3]+.5)*height/512.-.5;camera.applyInc(value-old);if(camera.getParam().tail(2)!=old.tail(2))throw std::runtime_error("Lens model changed");result.resolution[i]=Eigen::Vector2i(width,height);}
 return result;
}
size_t boundedUnsigned(const Json& value,size_t maximum,bool positive){
 if(!value.is_number_integer()||(!value.is_number_unsigned()&&value.get<int64_t>()<0))throw std::runtime_error("Nonintegral or negative identity");
 const auto number=value.get<uint64_t>();if(number>maximum||(positive&&number==0))throw std::runtime_error("Identity outside declared cap");return size_t(number);
}
void selfTest(const std::string& path){
 const auto original=calibration(path,512,512);int tests=0;
 for(const auto& size:std::vector<std::pair<int,int>>{{160,120},{320,240},{512,384}}){
  const auto resized=calibration(path,size.first,size.second);
  for(double z:{1.,3.,7.})for(double x:{-.3,0.,.3})for(double y:{-.3,0.,.3}){Eigen::Vector4d point(x,y,z,1.);Eigen::Vector2d source,target;if(!original.intrinsics[0].project(point,source)||!resized.intrinsics[0].project(point,target))throw std::runtime_error("Projection failed");Eigen::Vector2d expected((source.x()+.5)*size.first/512.-.5,(source.y()+.5)*size.second/512.-.5);if((target-expected).norm()>1e-9)throw std::runtime_error("Pixel-center calibration mismatch");++tests;}
  for(Eigen::Vector3d v:{Eigen::Vector3d::Zero().eval(),Eigen::Vector3d(1.,2.,9.81)}){if((resized.calib_accel_bias.getCalibrated(v)-v).norm()!=0||(resized.calib_gyro_bias.getCalibrated(v)-v).norm()!=0)throw std::runtime_error("Double IMU calibration");tests+=2;}
 }
 if(!declaredDimensions(512,512))throw std::runtime_error("Original native calibration missing");++tests;
 for(const auto& size:std::vector<std::pair<int,int>>{{0,120},{640,480},{512,513}}){if(declaredDimensions(size.first,size.second))throw std::runtime_error("Undeclared native dimensions accepted");++tests;}
 for(const auto& value:{Json(-1),Json(.5),Json(0),Json(uint64_t(2147483648ULL))}){bool rejected=false;try{boundedUnsigned(value,2147483647ULL,true);}catch(const std::exception&){rejected=true;}if(!rejected)throw std::runtime_error("Malformed internal graph ID accepted");++tests;}
 if(boundedUnsigned(Json(1),2147483647ULL,true)!=1||boundedUnsigned(Json(2147483647),2147483647ULL,true)!=2147483647ULL)throw std::runtime_error("Valid feature ID rejected");tests+=2;
 std::cout<<Json{{"authored_checks",tests},{"passed",true},{"real_sensor_rows_read",false},{"declared_projection_profiles",3},{"original_512x512_native_calibration",true},{"canonical_JS_height_limit",480}}.dump()<<'\n';
}
int main(int argc,char**argv){
 if(argc==3&&std::string(argv[1])=="--self-test"){selfTest(argv[2]);return 0;}
 if(argc!=9)return 2;
 const auto declaredWidth=clockNs(argv[5]),declaredHeight=clockNs(argv[6]);if(declaredWidth>512||declaredHeight>512)throw std::runtime_error("Dimension cap");const int width=declaredWidth,height=declaredHeight;if(!declaredDimensions(width,height))throw std::runtime_error("Undeclared dimensions");
 // API: features.jsonl IMU.csv shipped-calibration shipped-config WIDTH HEIGHT poses status.
 std::ifstream featureFile(argv[1]);if(!featureFile)throw std::runtime_error("Missing JS feature stream");
 const auto imus=imuIndex(argv[2]);if(imus.empty())throw std::runtime_error("Empty IMU input");
 auto calib=calibration(argv[3],width,height);basalt::VioConfig config;config.load(argv[4]);
 config.vio_debug=false;config.vio_extended_logging=false;config.vio_enforce_realtime=false;
 std::vector<basalt::OpticalFlowResult::Ptr> packets;std::map<int64_t,Support> supports;
 bool lost=false,ever=false;int64_t previousTarget=-1;std::set<size_t> previousIds;
 std::string line;while(std::getline(featureFile,line)){
  auto r=Json::parse(line);auto data=std::make_shared<basalt::OpticalFlowResult>();
  data->t_ns=clockNs(r.at("source_ns").get<std::string>());data->observations.resize(1);data->pyramid_levels.resize(1);
  if(data->t_ns<=previousTarget)throw std::runtime_error("Nonmonotonic camera target");
  if(r.at("synthetic_receipt_presentation")!=true||r.at("native_acquisition_qualified")!=false)throw std::runtime_error("Forged acquisition envelope");
  Support s;s.index=boundedUnsigned(r.at("source_camera_index"),1200,false);s.valid=r.at("source_valid").get<bool>()&&!r.at("repeat").get<bool>()&&!r.at("empty").get<bool>();
  if(boundedUnsigned(r.at("width"),512,true)!=size_t(width)||boundedUnsigned(r.at("height"),512,true)!=size_t(height))throw std::runtime_error("Feature/native dimension mismatch");
  if(r.at("source_valid").get<bool>()&&r.at("image_transform_id").get<std::string>()!="512u16-area-"+std::to_string(width)+"x"+std::to_string(height)+"-floor-div256-pixel-center-v1")throw std::runtime_error("Transform identity mismatch");
  if(!r.at("source_valid").get<bool>()&&!r.at("observations").empty())throw std::runtime_error("Features on invalid source");
  if(!r.at("adapter_ingestion_read_attempt").is_null())s.adapterRead=boundedUnsigned(r.at("adapter_ingestion_read_attempt"),1200,false);
  s.valid=s.valid&&(previousTarget<0||data->t_ns-previousTarget<=250000000);
  std::set<size_t> ids;double minx=1e20,miny=1e20,maxx=-1e20,maxy=-1e20;
  if(r.at("observations").size()>80)throw std::runtime_error("Current JS ID cap");
  for(const auto& p:r.at("observations")){
   if(!p.is_array()||p.size()!=3)throw std::runtime_error("Invalid observation tuple");
   if(!p.at(1).is_number()||!p.at(2).is_number())throw std::runtime_error("Nonnumeric feature coordinates");
   const size_t id=boundedUnsigned(p.at(0),2147483647ULL,true);const double x=p.at(1),y=p.at(2);
   if(id==0||!std::isfinite(x)||!std::isfinite(y)||x<0||y<0||x>=width||y>=height||!ids.insert(id).second)throw std::runtime_error("Invalid current JS observation");
   Eigen::AffineCompact2f affine=Eigen::AffineCompact2f::Identity();affine.translation()=Eigen::Vector2f(x,y);data->observations[0][id]=affine;data->pyramid_levels[0][id]=0;
   minx=std::min(minx,x);miny=std::min(miny,y);maxx=std::max(maxx,x);maxy=std::max(maxy,y);
  }
  s.count=ids.size();for(auto id:ids)if(previousIds.count(id))++s.shared;if(!ids.empty())s.area=(maxx-minx)*(maxy-miny)/double(width*height);
  const bool enough=s.valid&&s.count>=30&&s.shared>=30&&s.area>=.05;
  if((ever&&!enough)||!s.valid)lost=true;if(enough)ever=true;s.lost=lost;supports[data->t_ns]=s;previousTarget=data->t_ns;previousIds=std::move(ids);packets.push_back(data);
  if(packets.size()>1201)throw std::runtime_error("Camera cap");
 }
 tbb::global_control limit(tbb::global_control::max_allowed_parallelism,1);
 auto vio=std::make_shared<basalt::SqrtKeypointVioEstimator<double>>(Eigen::Vector3d(0,0,-9.81),calib,config);
 tbb::concurrent_bounded_queue<basalt::PoseVelBiasState<double>::Ptr> states;states.set_capacity(10);vio->out_state_queue=&states;
 std::ofstream output(argv[7]);if(!output)throw std::runtime_error("Output unavailable");size_t emitted=0,supported=0;
 std::thread receiver([&]{int64_t last=-1;bool outputLost=false;while(true){
  basalt::PoseVelBiasState<double>::Ptr state;states.pop(state);const auto receipt=steadyNs();if(!state)break;
  Emission e;{std::lock_guard<std::mutex> lock(mutex);e=emissions.at(state->t_ns);}const auto s=supports.at(state->t_ns);
  const bool finite=state->T_w_i.matrix().allFinite();const bool clock=e.consumed>=state->t_ns&&e.consumed-state->t_ns<=10000000&&e.maxGap<=20000000&&e.revision==0&&receipt>=e.host&&e.host>=0&&state->t_ns>last;last=std::max(last,state->t_ns);
  if(!finite||!clock||!s.valid||s.lost)outputLost=true;const bool eligible=finite&&clock&&s.valid&&!s.lost&&!outputLost&&s.count>=30&&s.shared>=30&&s.area>=.05;
  Json row{{"width",width},{"height",height},{"target_ns",state->t_ns},{"source_camera_index",s.index},{"adapter_ingestion_read_attempt",s.adapterRead},{"source_clock","TUMVI-export-author-shared-nanoseconds-center-of-image-exposure"},{"clock_epoch","room1-author-export-1"},{"frame_epoch","Basalt-source-initial-origin-1"},{"frame","Basalt-local-world-from-IMU-body-T_world_imu"},{"units","m"},{"consumed_imu_ns",e.consumed},{"maximum_consumed_imu_gap_ns",e.maxGap},{"emission_steady_ns",e.host},{"receipt_steady_ns",receipt},{"revision",e.revision},{"finite",finite},{"synthetic_support_eligible",eligible},{"support_kind","public-source-diagnostic-not-native-qualified"},{"source_valid",s.valid},{"support_lost",s.lost||outputLost},{"current_unique_landmark_ids",s.count},{"shared_unique_landmark_ids",s.shared},{"bbox_area_ratio",s.area},{"native_qualified_position",false},{"native_build",nullptr},{"sensor_to_host_mapping",nullptr},{"native_acquisition_uncertainty_ns",nullptr},{"physical_up_qualification",nullptr},{"frontend_envelopes","synthetic-source-replay-plumbing-not-acquisition"}};
  if(finite){const auto p=state->T_w_i.translation();const auto q=state->T_w_i.unit_quaternion();row["position"]=Json::array({p.x(),p.y(),p.z()});row["quaternion_wxyz"]=Json::array({q.w(),q.x(),q.y(),q.z()});}else{row["position"]=nullptr;row["quaternion_wxyz"]=nullptr;}
  output<<row.dump()<<'\n';++emitted;if(eligible)++supported;
 }});
 size_t cursor=0,submitted=0;bool integrityLost=false;auto pushImu=[&](const Imu& row){auto value=std::make_shared<basalt::ImuData<double>>();value->t_ns=row.time;value->accel=row.accel;value->gyro=row.gyro;vio->imu_data_queue.push(value);};
 pushImu(imus[cursor++]);vio->initialize(Eigen::Vector3d::Zero(),Eigen::Vector3d::Zero());
 for(const auto& data:packets){
  const auto future=std::upper_bound(imus.begin()+cursor,imus.end(),data->t_ns,[](int64_t time,const Imu& row){return time<row.time;});
  if(future==imus.end()){integrityLost=true;break;}
  vio->vision_data_queue.push(data);++submitted;
  while(cursor<imus.size()&&imus[cursor].time<=data->t_ns)pushImu(imus[cursor++]);pushImu(imus[cursor++]);
 }
 vio->vision_data_queue.push(nullptr);vio->imu_data_queue.push(nullptr);vio->maybe_join();vio->drain_input_queues();receiver.join();
 Json summary{{"width",width},{"height",height},{"selected_queries",packets.size()},{"submitted_queries",submitted},{"emitted_states",emitted},{"diagnostic_supported",supported},{"native_qualified_positions",0},{"source_integrity_lost",integrityLost},{"ground_truth_read",false},{"IMU_affine_calibration_identity_for_author_corrected_export",true},{"frontend","actual-unchanged-JSfeat-and-current-identity-adapter"}};
 std::ofstream status(argv[8]);status<<summary.dump(2)<<'\n';return integrityLost?3:0;
}
