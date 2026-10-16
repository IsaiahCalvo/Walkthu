// MIT: original Walkthu loader/consumer only; unchanged upstream algorithms retain BSD3.
#include "../basalt-runtime/authored/common.h"
#include <basalt/optical_flow/frame_to_frame_optical_flow.h>
#include <basalt/vi_estimator/sqrt_keypoint_vio.h>
#include <opencv2/imgcodecs.hpp>
#include <opencv2/imgproc.hpp>
#include <tbb/global_control.h>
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
struct Support {int count=0,shared=0;double area=0;bool valid=false,lost=false;size_t index=0;};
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
basalt::Calibration<double> calibration(const std::string& path,bool mono,bool lowres){
 auto result=loadCalibration(path,mono);
 // Author calibrated EuRoC exports already corrected axis scale/misalignment and fixed bias.
 result.calib_accel_bias.getParam().setZero();result.calib_gyro_bias.getParam().setZero();
 if(lowres)for(size_t i=0;i<result.intrinsics.size();++i){auto& camera=result.intrinsics[i];if(camera.getName()!="ds"||camera.getN()!=6)throw std::runtime_error("Unexpected camera model");auto old=camera.getParam();auto value=old;value[0]*=160./512;value[1]*=120./512;value[2]=(old[2]+.5)*160./512-.5;value[3]=(old[3]+.5)*120./512-.5;camera.applyInc(value-old);if(camera.getParam().tail(2)!=old.tail(2))throw std::runtime_error("Lens model changed");result.resolution[i]=Eigen::Vector2i(160,120);}
 return result;
}
cv::Mat pixels(const Path& file,bool lowres){
 auto input=cv::imread(file.string(),cv::IMREAD_UNCHANGED);if(input.type()!=CV_16UC1||input.cols!=512||input.rows!=512)throw std::runtime_error("Missing/invalid source image");
 if(!lowres)return input;
 cv::Mat floating,resized;input.convertTo(floating,CV_64FC1);cv::resize(floating,resized,cv::Size(160,120),0,0,cv::INTER_AREA);cv::Mat output(120,160,CV_16UC1);
 for(int y=0;y<120;++y)for(int x=0;x<160;++x)output.at<uint16_t>(y,x)=uint16_t(std::clamp(std::floor(resized.at<double>(y,x)/256.),0.,255.))*256;
 return output;
}
bool same(const cv::Mat& a,const cv::Mat& b){return !a.empty()&&a.type()==b.type()&&a.size()==b.size()&&std::memcmp(a.ptr(),b.ptr(),a.total()*a.elemSize())==0;}
void selfTest(const std::string& path){
 const auto original=calibration(path,true,false),resized=calibration(path,true,true);int tests=0;
 for(double z:{1.,3.,7.})for(double x:{-.3,0.,.3})for(double y:{-.3,0.,.3}){Eigen::Vector4d point(x,y,z,1.);Eigen::Vector2d source,target;if(!original.intrinsics[0].project(point,source)||!resized.intrinsics[0].project(point,target))throw std::runtime_error("Projection failed");Eigen::Vector2d expected((source.x()+.5)*160/512-.5,(source.y()+.5)*120/512-.5);if((target-expected).norm()>1e-9)throw std::runtime_error("Pixel-center calibration mismatch");++tests;}
 for(Eigen::Vector3d v:{Eigen::Vector3d::Zero().eval(),Eigen::Vector3d(1.,2.,9.81)}){if((resized.calib_accel_bias.getCalibrated(v)-v).norm()!=0||(resized.calib_gyro_bias.getCalibrated(v)-v).norm()!=0)throw std::runtime_error("Double IMU calibration");tests+=2;}
 std::cout<<Json{{"authored_checks",tests},{"passed",true},{"real_sensor_rows_read",false}}.dump()<<'\n';
}
int main(int argc,char**argv){
 if(argc==3&&std::string(argv[1])=="--self-test"){selfTest(argv[2]);return 0;}
 if(argc!=8)return 2;
 const Path root=Path(argv[1]);const std::string mode=argv[2],control=argv[3];const bool mono=mode!="stereo",lowres=mode=="lowres";
 if((mode!="stereo"&&mode!="mono"&&mode!="lowres")||(control!="nominal"&&control!="empty"&&control!="frozen"))throw std::runtime_error("Unknown fixed case");
 const auto camera0=cameraIndex(root/"mav0/cam0/data.csv");const auto camera1=mono?std::vector<Camera>{}:cameraIndex(root/"mav0/cam1/data.csv");const auto imus=imuIndex(root/"mav0/imu0/data.csv");
 if(camera0.empty()||imus.empty())throw std::runtime_error("Empty input source");
 std::map<int64_t,std::string> second;for(const auto& row:camera1)second.emplace(row.time,row.file);
 std::vector<Camera> selected;int64_t retained=-1;
 for(const auto& row:camera0){if(lowres&&retained>=0&&row.time-retained<125000000)continue;selected.push_back(row);retained=row.time;if(control!="nominal"&&selected.size()==121)break;}
 auto calib=calibration(argv[4],mono,lowres);basalt::VioConfig config;config.load(argv[5]);if(config.optical_flow_type!="frame_to_frame"||config.optical_flow_pattern!=51||config.optical_flow_skip_frames!=1)throw std::runtime_error("Unfrozen frontend specialization");
 config.vio_debug=false;config.vio_extended_logging=false;config.vio_enforce_realtime=false;
 tbb::global_control limit(tbb::global_control::max_allowed_parallelism,1);cv::setNumThreads(1);
 auto vio=std::make_shared<basalt::SqrtKeypointVioEstimator<double>>(Eigen::Vector3d(0,0,-9.81),calib,config);
 auto flow=std::make_shared<basalt::FrameToFrameOpticalFlow<float,basalt::Pattern51>>(config,calib);
 tbb::concurrent_bounded_queue<basalt::OpticalFlowResult::Ptr> features;features.set_capacity(10);flow->output_queue=&features;
 tbb::concurrent_bounded_queue<basalt::PoseVelBiasState<double>::Ptr> states;states.set_capacity(10);vio->out_state_queue=&states;
 std::map<int64_t,Input> inputs;std::map<int64_t,Support> supports;std::ofstream output(argv[6]);if(!output)throw std::runtime_error("Missing output file");
 std::atomic<size_t> emitted=0,supported=0,featureQueries=0;bool supportLost=false,everSupported=false;int64_t previousTarget=-1;std::set<size_t> previousIds;
 std::thread bridge([&]{while(true){basalt::OpticalFlowResult::Ptr row;features.pop(row);if(!row){vio->vision_data_queue.push(nullptr);break;}Input input;{std::lock_guard<std::mutex> lock(mutex);input=inputs.at(row->t_ns);}Support support;support.index=input.index;support.valid=input.valid&&!input.repeat&&!input.empty;std::set<size_t> ids;
  for(size_t camera=0;camera<row->observations.size();++camera){double minx=1e20,miny=1e20,maxx=-1e20,maxy=-1e20;for(const auto& [id,transform]:row->observations[camera]){const auto p=transform.translation();if(!p.allFinite()||p.x()<0||p.y()<0||p.x()>=calib.resolution[camera].x()||p.y()>=calib.resolution[camera].y()){support.valid=false;continue;}ids.insert(id);minx=std::min(minx,double(p.x()));miny=std::min(miny,double(p.y()));maxx=std::max(maxx,double(p.x()));maxy=std::max(maxy,double(p.y()));}if(maxx>=minx&&maxy>=miny)support.area=std::max(support.area,(maxx-minx)*(maxy-miny)/double(calib.resolution[camera].prod()));}
  support.count=ids.size();for(size_t id:ids)if(previousIds.count(id))++support.shared;
  support.valid=support.valid&&(previousTarget<0||(row->t_ns>previousTarget&&row->t_ns-previousTarget<=250000000));
  const bool enough=support.valid&&support.count>=30&&support.shared>=30&&support.area>=.05;
  if((everSupported&&!enough)||!support.valid)supportLost=true;if(enough)everSupported=true;support.lost=supportLost;previousTarget=row->t_ns;previousIds=std::move(ids);
  {std::lock_guard<std::mutex> lock(mutex);supports[row->t_ns]=support;}++featureQueries;vio->vision_data_queue.push(row);
 }});
 std::thread receiver([&]{int64_t last=-1;bool outputLost=false;while(true){basalt::PoseVelBiasState<double>::Ptr state;states.pop(state);const int64_t receipt=steadyNs();if(!state)break;Emission e;Support s;{std::lock_guard<std::mutex> lock(mutex);e=emissions.at(state->t_ns);s=supports.at(state->t_ns);}const bool finite=state->T_w_i.matrix().allFinite();const bool clock=e.consumed>=state->t_ns&&e.consumed-state->t_ns<=10000000&&e.maxGap<=20000000&&e.revision==0&&receipt>=e.host&&e.host>=0&&state->t_ns>last;last=std::max(last,state->t_ns);if(!finite||!clock||!s.valid||s.lost)outputLost=true;const bool eligible=finite&&clock&&s.valid&&!s.lost&&!outputLost&&s.count>=30&&s.shared>=30&&s.area>=.05;const auto p=state->T_w_i.translation();const auto q=state->T_w_i.unit_quaternion();
  Json row{{"target_ns",state->t_ns},{"source_camera_index",s.index},{"source_clock","TUMVI-export-author-shared-nanoseconds-center-of-image-exposure"},{"clock_epoch","room1-author-export-1"},{"frame_epoch","Basalt-source-initial-origin-1"},{"frame","Basalt-local-world-from-IMU-body-T_world_imu"},{"units","m"},{"consumed_imu_ns",e.consumed},{"maximum_consumed_imu_gap_ns",e.maxGap},{"emission_steady_ns",e.host},{"receipt_steady_ns",receipt},{"revision",e.revision},{"finite",finite},{"synthetic_support_eligible",eligible},{"support_kind","public-source-diagnostic-not-native-qualified"},{"source_valid",s.valid},{"support_lost",s.lost||outputLost},{"current_unique_landmark_ids",s.count},{"shared_unique_landmark_ids",s.shared},{"bbox_area_ratio",s.area},{"native_qualified_position",false},{"native_build",nullptr},{"sensor_to_host_mapping",nullptr},{"native_acquisition_uncertainty_ns",nullptr},{"physical_up_qualification",nullptr}};
  if(finite){row["position"]=Json::array({p.x(),p.y(),p.z()});row["quaternion_wxyz"]=Json::array({q.w(),q.x(),q.y(),q.z()});}else{row["position"]=nullptr;row["quaternion_wxyz"]=nullptr;}output<<row.dump()<<'\n';++emitted;if(eligible)++supported;
 }});
 size_t imuCursor=0,decoded=0,repeated=0,emptyCount=0;bool integrityLost=false;std::string failure;std::vector<cv::Mat> previous(calib.intrinsics.size()),frozen(calib.intrinsics.size());
 auto pushImu=[&](const Imu& row){auto value=std::make_shared<basalt::ImuData<double>>();value->t_ns=row.time;value->accel=row.accel;value->gyro=row.gyro;vio->imu_data_queue.push(value);};
 pushImu(imus[imuCursor++]);
 vio->initialize(Eigen::Vector3d::Zero(),Eigen::Vector3d::Zero());
 for(const auto& camera:selected){auto future=std::upper_bound(imus.begin()+imuCursor,imus.end(),camera.time,[](int64_t time,const Imu& row){return time<row.time;});if(future==imus.end()){integrityLost=true;failure="missing-later-IMU-abstain-remaining";break;}
  auto frame=std::make_shared<basalt::OpticalFlowInput>();frame->t_ns=camera.time;frame->img_data.resize(calib.intrinsics.size());bool repeat=true,allEmpty=true;
  try{for(size_t i=0;i<calib.intrinsics.size();++i){std::string name=camera.file;if(i){auto found=second.find(camera.time);if(found==second.end())throw std::runtime_error("Missing exact stereo source pair");name=found->second;}auto image=pixels(root/(i?"mav0/cam1/data":"mav0/cam0/data")/name,lowres);if(control=="empty")image.setTo(0);if(control=="frozen"){if(frozen[i].empty())frozen[i]=image.clone();else image=frozen[i].clone();}repeat=repeat&&same(previous[i],image);allEmpty=allEmpty&&cv::countNonZero(image)==0;previous[i]=image.clone();frame->img_data[i].img=std::make_shared<basalt::ManagedImage<uint16_t>>(image.cols,image.rows);std::memcpy(frame->img_data[i].img->ptr,image.ptr(),image.total()*image.elemSize());frame->img_data[i].exposure=0.;}
  }catch(const std::exception&){integrityLost=true;failure="missing-or-unsafe-image-stop-and-abstain-remaining";break;}
  {std::lock_guard<std::mutex> lock(mutex);inputs.emplace(camera.time,Input{camera.index,true,repeat,allEmpty});}++decoded;if(repeat)++repeated;if(allEmpty)++emptyCount;flow->input_queue.push(frame);
  // Release past IMU after vision enqueue to avoid bounded startup-queue deadlock.
  while(imuCursor<imus.size()&&imus[imuCursor].time<=camera.time)pushImu(imus[imuCursor++]);
  // Release the actual first raw later IMU, never retimestamp it here.
  pushImu(imus[imuCursor++]);
 }
 flow->input_queue.push(nullptr);vio->imu_data_queue.push(nullptr);bridge.join();vio->maybe_join();vio->drain_input_queues();receiver.join();flow.reset();
 Json summary{{"mode",mode},{"control",control},{"source_camera_queries",camera0.size()},{"selected_queries",selected.size()},{"skipped_by_fixed_decimation_or_control_prefix",camera0.size()-selected.size()},{"decoded_queries",decoded},{"frontend_queries",featureQueries.load()},{"emitted_states",emitted.load()},{"diagnostic_supported",supported.load()},{"native_qualified_positions",0},{"repeated_transformed_pixel_queries",repeated},{"empty_pixel_queries",emptyCount},{"source_integrity_lost",integrityLost},{"failure",failure},{"ground_truth_read",false},{"IMU_affine_calibration_identity_for_author_corrected_export",true},{"exposure_duration","not-provided-to-source-frontend-unused"}};
 std::ofstream status(argv[7]);status<<summary.dump(2)<<'\n';return integrityLost?3:0;
}
