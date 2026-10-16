// MIT ingress/stream wrapper; unchanged cached Basalt BSD3/FAST numerical source.
#include "../../basalt-runtime/authored/common.h"
#include <basalt/optical_flow/frame_to_frame_optical_flow.h>
#include <tbb/global_control.h>
#include <array>
#include <iostream>
#include <limits>
#include <set>
using Json=nlohmann::json;
using Flow=basalt::FrameToFrameOpticalFlow<float,basalt::Pattern51>;
static void require(bool value,const char* reason){if(!value)throw std::runtime_error(reason);}
static int64_t ns(const Json& value){
 require(value.is_string(),"source-ns-type");const auto s=value.get<std::string>();
 require(!s.empty()&&s.size()<=19&&(s=="0"||s[0]!='0'),"canonical-source-ns");
 int64_t out=0;for(char c:s){require(c>='0'&&c<='9',"canonical-source-ns");const int digit=c-'0';require(out<=(std::numeric_limits<int64_t>::max()-digit)/10,"source-ns-overflow");out=out*10+digit;}return out;
}
static uint32_t integer(const Json& value,uint32_t cap){require(value.is_number_integer()&&!value.is_number_float()&&value>=0&&value<=cap,"exact-integer");return value.get<uint32_t>();}
static std::string text(const Json& value){require(value.is_string(),"bounded-text");const auto s=value.get<std::string>();require(!s.empty()&&s.size()<=128,"bounded-text");return s;}
static Json read(){
 std::array<unsigned char,4> prefix{};std::cin.read(reinterpret_cast<char*>(prefix.data()),4);require(std::cin.gcount()==4,"truncated-command-prefix");
 const uint32_t size=prefix[0]|uint32_t(prefix[1])<<8|uint32_t(prefix[2])<<16|uint32_t(prefix[3])<<24;require(size>0&&size<=16384,"bounded-command");
 std::string raw(size,'\0');std::cin.read(raw.data(),size);require(uint32_t(std::cin.gcount())==size,"truncated-command");return Json::parse(raw);
}
static void write(const Json& value){
 const auto raw=value.dump();require(raw.size()>0&&raw.size()<=262144,"bounded-response");uint32_t n=uint32_t(raw.size());
 for(int i=0;i<4;++i)std::cout.put(char((n>>(8*i))&255));std::cout.write(raw.data(),raw.size());std::cout.flush();require(bool(std::cout),"response-write");
}
static int selftest(){
 require(ns(Json("9223372036854775807"))==std::numeric_limits<int64_t>::max(),"selftest-ns");require(integer(Json(0),2147483647)==0,"selftest-id-zero");
 for(const auto& value:{Json(-1),Json(1.5),Json(true),Json(2147483648ULL)}){bool failed=false;try{integer(value,2147483647);}catch(...){failed=true;}require(failed,"selftest-integer-rejection");}
 for(const auto& value:{Json("01"),Json("-1"),Json("9223372036854775808"),Json(10)}){bool failed=false;try{ns(value);}catch(...){failed=true;}require(failed,"selftest-clock-rejection");}
 std::cerr<<"native ingress selftest:10 assertions passed; no image/flow/backend execution\n";return 0;
}
int main(int argc,char**argv){
 try{
  if(argc==2&&std::string(argv[1])=="--self-test")return selftest();
  require(argc==3,"calibration-config-arguments");auto calib=loadCalibration(argv[1],true);const int width=calib.resolution[0].x(),height=calib.resolution[0].y();require((width==320&&height==240)||(width==240&&height==240)||(width==120&&height==120),"declared-calibration-resolution");
  basalt::VioConfig config;config.load(argv[2]);
  require(config.optical_flow_type=="frame_to_frame"&&config.optical_flow_pattern==51&&(config.optical_flow_detection_grid_size==40||config.optical_flow_detection_grid_size==20)&&config.optical_flow_levels==3&&config.optical_flow_skip_frames==1&&config.optical_flow_max_iterations==5&&config.optical_flow_max_recovered_dist2==.04f&&config.optical_flow_epipolar_error==.005f,"original-frontend-configuration");
  tbb::global_control serial(tbb::global_control::max_allowed_parallelism,1);
  tbb::concurrent_bounded_queue<basalt::OpticalFlowResult::Ptr> output;output.set_capacity(1);
  auto flow=std::make_shared<Flow>(config,calib);flow->output_queue=&output;
  write(Json{{"status","ready"},{"protocol","walkthu-basalt-frontend-stream-v1"},{"resolution",{width,height}},{"id_zero_preserved",true},{"native_acquisition_qualified",false}});
  int64_t previous=-1;uint32_t frames=0;Json scope;bool zero=false;
  for(;;){
   const Json header=read();require(header.is_object(),"command-object");const auto action=text(header.at("action"));
   if(action=="finish"){require(header.size()==1,"finish-cardinality");write(Json{{"status","finished"},{"frames",frames},{"zero_id_seen",zero}});flow.reset();return 0;}
   require(action=="frame"&&header.size()==10,"frame-command-fields");
   const int64_t stamp=ns(header.at("source_ns"));require(stamp>previous,"strict-source-clock");require(integer(header.at("ordinal"),10000)==frames,"exact-frame-ordinal");
   require(integer(header.at("width"),320)==uint32_t(width)&&integer(header.at("height"),240)==uint32_t(height)&&integer(header.at("bytes"),76800)==uint32_t(width*height),"fixed-gray8-geometry");
   const auto capture=text(header.at("capture_id"));const Json owner={{"source_clock",text(header.at("source_clock"))},{"clock_epoch",text(header.at("clock_epoch"))},{"frame_epoch",text(header.at("frame_epoch"))}};
   if(frames==0)scope=owner;else require(owner==scope,"immutable-source-scope-reset-required");
   std::array<unsigned char,76800> gray{};std::cin.read(reinterpret_cast<char*>(gray.data()),width*height);require(std::cin.gcount()==width*height,"truncated-gray8");
   auto source=std::make_shared<basalt::OpticalFlowInput>();source->t_ns=stamp;source->img_data.resize(1);auto image=std::make_shared<basalt::ManagedImage<uint16_t>>(width,height);source->img_data[0].img=image;source->img_data[0].exposure=0.;
   for(int y=0;y<height;++y)for(int x=0;x<width;++x)(*image)(x,y)=uint16_t(gray[y*width+x])*256;
   flow->processFrame(stamp,source);basalt::OpticalFlowResult::Ptr result;require(output.try_pop(result)&&result&&result->t_ns==stamp&&result->observations.size()==1,"one-frontend-result");
   require(result->observations[0].size()<=512,"current-id-cap-no-truncation");Json affine=Json::array();
   for(const auto& [id,transform]:result->observations[0]){
    require(id<=2147483647ULL&&transform.matrix().allFinite(),"exact-id-or-finite-affine");zero|=id==0;
    Json matrix=Json::array();for(int col=0;col<3;++col)for(int row=0;row<2;++row)matrix.push_back(transform.matrix()(row,col));
    affine.push_back(Json::array({id,matrix}));
   }
   Json reply={{"status","processed"},{"source_ns",std::to_string(stamp)},{"ordinal",frames},{"capture_id",capture},{"scope",scope},{"affines",affine},{"full_affine_state_retained",true},{"native_acquisition_qualified",false}};
   write(reply);previous=stamp;++frames;
  }
 }catch(const std::exception& error){std::cerr<<"frontend-terminal:"<<error.what()<<'\n';return 1;}
}
