// MIT bounded ABI wrapper. Original Basalt BSD3 SE2/normalized-patch equations
// and extracted scalar FAST are compiled unchanged from separately pinned files.
#include "common.h"
#include <basalt/optical_flow/frame_to_frame_optical_flow.h>
#include <tbb/global_control.h>
#include <array>
#include <cstdio>
#include <cstdlib>
#include <map>
#include <limits>
using Json=nlohmann::json;
using Flow=basalt::FrameToFrameOpticalFlow<float,basalt::Pattern51>;
static std::array<uint8_t,230400> pixels;
static std::map<uintptr_t,uint32_t> allocations;
static std::shared_ptr<Flow> flow;
static tbb::concurrent_bounded_queue<basalt::OpticalFlowResult::Ptr> output;
static std::string response;
static Json scope;
static int64_t previous=-1;
static uint32_t frames=0;
static uint32_t width=0,height=0;
static bool created=false,closed=false;
static void require(bool value,const char* reason){if(!value){std::fprintf(stderr,"WALKTHU_FRONTEND_ABI:%s\n",reason);std::abort();}}
static int64_t ns(const Json& value){
 require(value.is_string(),"source-ns-type");const auto s=value.get<std::string>();
 require(!s.empty()&&s.size()<=19&&(s=="0"||s[0]!='0'),"canonical-source-ns");
 int64_t out=0;for(char c:s){require(c>='0'&&c<='9',"canonical-source-ns");int digit=c-'0';require(out<=(std::numeric_limits<int64_t>::max()-digit)/10,"source-ns-overflow");out=out*10+digit;}return out;
}
static uint32_t integer(const Json& value,uint32_t cap){require(value.is_number_integer()&&!value.is_number_float()&&value>=0&&value<=cap,"exact-integer");return value.get<uint32_t>();}
static std::string text(const Json& value){require(value.is_string(),"bounded-text");auto s=value.get<std::string>();require(!s.empty()&&s.size()<=128,"bounded-text");return s;}
extern "C" uintptr_t walkthu_front_gray_ptr(){return reinterpret_cast<uintptr_t>(pixels.data());}
extern "C" uint32_t walkthu_front_gray_len(){return width*height;}
extern "C" uintptr_t walkthu_front_alloc(uint32_t n){require(n>0&&n<=16384&&allocations.size()<4,"allocation-cap");auto p=std::malloc(n);require(p!=nullptr,"allocation-failed");auto key=reinterpret_cast<uintptr_t>(p);allocations[key]=n;return key;}
extern "C" int walkthu_front_free(uintptr_t p){auto found=allocations.find(p);require(found!=allocations.end(),"unknown-allocation");std::free(reinterpret_cast<void*>(p));allocations.erase(found);return 0;}
extern "C" uintptr_t walkthu_front_result_ptr(){return reinterpret_cast<uintptr_t>(response.data());}
extern "C" uint32_t walkthu_front_result_len(){require(response.size()<=262144,"response-cap");return response.size();}
extern "C" int walkthu_front_call(uintptr_t p,uint32_t n){
 auto found=allocations.find(p);require(found!=allocations.end()&&n<=found->second,"input-range");
 auto header=Json::parse(reinterpret_cast<const char*>(p),reinterpret_cast<const char*>(p)+n);require(header.is_object(),"command-object");auto action=text(header.at("action"));Json result;
 if(action=="create"){
  require(!created&&header.size()==1,"fresh-module-world-required");created=true;
  auto calib=loadCalibration("/run/calibration.json",true);width=calib.resolution[0].x();height=calib.resolution[0].y();require(width>=64&&width<=480&&height>=64&&height<=480&&width*height<=pixels.size(),"bounded-declared-calibration-resolution");
  basalt::VioConfig config;config.load("/run/config.json");
  require(config.optical_flow_type=="frame_to_frame"&&config.optical_flow_pattern==51&&config.optical_flow_detection_grid_size==40&&config.optical_flow_levels==3&&config.optical_flow_skip_frames==1&&config.optical_flow_max_iterations==5&&config.optical_flow_max_recovered_dist2==.04f&&config.optical_flow_epipolar_error==.005f,"original-frontend-configuration");
  output.set_capacity(1);flow=std::make_shared<Flow>(config,calib);flow->output_queue=&output;
  result={{"status","ready"},{"protocol","walkthu-basalt-wasi-high-detail-frontend-v1"},{"resolution",{width,height}},{"capacity_profile","experimental-isotropic-cap480-square/v1"},{"maximum_resolution",{480,480}},{"maximum_pixels",230400},{"detection_grid_size",40},{"id_zero_preserved",true},{"native_acquisition_qualified",false}};
 }else{
  require(created&&!closed&&bool(flow),"fresh-module-reset-required");
  if(action=="finish"){require(header.size()==1,"finish-cardinality");flow.reset();closed=true;result={{"status","finished"},{"frames",frames}};}
  else{
   require(action=="frame"&&header.size()==10,"frame-command-fields");auto stamp=ns(header.at("source_ns"));require(stamp>previous,"strict-source-clock");require(integer(header.at("ordinal"),10000)==frames,"exact-frame-ordinal");
   require(integer(header.at("width"),480)==width&&integer(header.at("height"),480)==height&&integer(header.at("bytes"),230400)==width*height,"declared-gray8-geometry");
   auto capture=text(header.at("capture_id"));Json owner={{"source_clock",text(header.at("source_clock"))},{"clock_epoch",text(header.at("clock_epoch"))},{"frame_epoch",text(header.at("frame_epoch"))}};
   if(frames==0)scope=owner;else require(scope==owner,"immutable-source-scope-reset-required");
   auto source=std::make_shared<basalt::OpticalFlowInput>();source->t_ns=stamp;source->img_data.resize(1);auto image=std::make_shared<basalt::ManagedImage<uint16_t>>(width,height);source->img_data[0].img=image;source->img_data[0].exposure=0.;
   for(unsigned y=0;y<height;++y)for(unsigned x=0;x<width;++x)(*image)(x,y)=uint16_t(pixels[y*width+x])*256;
   flow->processFrame(stamp,source);basalt::OpticalFlowResult::Ptr current;require(output.try_pop(current)&&current&&current->t_ns==stamp&&current->observations.size()==1,"one-frontend-result");
   require(current->observations[0].size()<=512,"current-id-cap-no-truncation");Json affines=Json::array();
   for(const auto& [id,transform]:current->observations[0]){require(id<=2147483647ULL&&transform.matrix().allFinite(),"exact-id-or-finite-affine");Json matrix=Json::array();for(int col=0;col<3;++col)for(int row=0;row<2;++row)matrix.push_back(transform.matrix()(row,col));affines.push_back(Json::array({id,matrix}));}
   result={{"status","processed"},{"source_ns",std::to_string(stamp)},{"ordinal",frames},{"capture_id",capture},{"scope",scope},{"affines",affines},{"full_affine_state_retained",true},{"native_acquisition_qualified",false}};previous=stamp;++frames;
  }
 }
 response=result.dump();require(response.size()>0&&response.size()<=262144,"bounded-response");return 0;
}
