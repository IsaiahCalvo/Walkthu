// MIT authored admission/parity harness; upstream BSD3 algorithms are included unchanged.
// SOURCE ONLY: neither this harness nor its synthetic frames have been executed.
#include "../basalt-runtime/authored/common.h"
#include <basalt/optical_flow/frame_to_frame_optical_flow.h>
#include <tbb/global_control.h>
#include <fstream>
#include <set>
#include <opencv2/core/utility.hpp>
using Flow=basalt::FrameToFrameOpticalFlow<float,basalt::Pattern51>;
using Json=nlohmann::json;
static void insist(bool ok){if(!ok)throw std::runtime_error("Authored frontend parity contract");}
template<class T>void bytes(std::ofstream& out,const T& v){out.write(reinterpret_cast<const char*>(&v),sizeof(v));}
int main(int argc,char**argv){
 if(argc!=3&&argc!=4)return 2;
 if(argc==4){insist(std::string(argv[3])=="disable-optimized");cv::setUseOptimized(false);}
 auto calib=loadCalibration(argv[1],true);calib.resolution[0]=Eigen::Vector2i(320,240);
 auto& camera=calib.intrinsics[0];const auto original=camera.getParam();auto value=original;value[0]*=320./512;value[1]*=240./512;value[2]=(original[2]+.5)*320./512-.5;value[3]=(original[3]+.5)*240./512-.5;camera.applyInc(value-original);
 basalt::VioConfig config;config.optical_flow_detection_grid_size=40;config.optical_flow_levels=3;config.optical_flow_pattern=51;config.optical_flow_skip_frames=1;config.optical_flow_max_iterations=5;config.optical_flow_max_recovered_dist2=.04;config.optical_flow_epipolar_error=.005;
 tbb::global_control serial(tbb::global_control::max_allowed_parallelism,1);
 std::ofstream out(argv[2],std::ios::binary);insist(bool(out));Json counts=Json::object();
 for(const auto& kind:{std::string("nominal"),std::string("empty"),std::string("frozen")}){
  auto flow=std::make_shared<Flow>(config,calib);tbb::concurrent_bounded_queue<basalt::OpticalFlowResult::Ptr> output;output.set_capacity(1);flow->output_queue=&output;
  size_t maximum=0,sharedMaximum=0;std::set<size_t> previous;
  for(int frame=0;frame<16;++frame){
   auto source=std::make_shared<basalt::OpticalFlowInput>();source->t_ns=1000000000LL+frame*50000000LL;source->img_data.resize(1);auto image=std::make_shared<basalt::ManagedImage<uint16_t>>(320,240);source->img_data[0].img=image;source->img_data[0].exposure=0.;
   const unsigned shift=kind=="nominal"?unsigned(frame):0;
   for(unsigned y=0;y<240;++y)for(unsigned x=0;x<320;++x){const unsigned seed=((x+320-shift)/5)*73856093u^(y/5)*19349663u;(*image)(x,y)=kind=="empty"?0:uint16_t(((seed%220)+15)*256);}
#ifdef WALKTHU_DIRECT_FRONTEND
   flow->processFrame(source->t_ns,source);
#else
   flow->input_queue.push(source);
#endif
   basalt::OpticalFlowResult::Ptr result;output.pop(result);insist(result&&result->t_ns==source->t_ns&&result->observations.size()==1);
   const uint64_t count=result->observations[0].size();bytes(out,result->t_ns);bytes(out,count);std::set<size_t> ids;size_t shared=0;
   for(const auto& [id,transform]:result->observations[0]){insist(id<=2147483647ULL&&transform.matrix().allFinite());const uint64_t stable=id;bytes(out,stable);for(int column=0;column<3;++column)for(int row=0;row<2;++row){const float value=transform.matrix()(row,column);bytes(out,value);}ids.insert(id);shared+=previous.count(id);}
   maximum=std::max(maximum,size_t(count));sharedMaximum=std::max(sharedMaximum,shared);previous=std::move(ids);
  }
#ifndef WALKTHU_DIRECT_FRONTEND
  flow->input_queue.push(nullptr);basalt::OpticalFlowResult::Ptr end;output.pop(end);insist(!end);
#endif
  flow.reset();counts[kind]=Json{{"frames",16},{"maximum_current_ids",maximum},{"maximum_shared_ids",sharedMaximum},{"native_qualified_positions",0}};
 }
 out.flush();insist(bool(out));std::cout<<Json{{"scope","authored-scheduling-parity-not-acquisition-or-tracking-qualification"},{"cases",counts},{"source_ns_exact",true},{"opencv_use_optimized",cv::useOptimized()},{"native_qualified_positions",0}}.dump()<<'\n';
}
