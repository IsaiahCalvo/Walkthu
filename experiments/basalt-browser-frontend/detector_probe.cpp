// MIT authored comparison harness; no public images/truth/positions or detector tuning.
#include <basalt/utils/keypoints.h>
#include <opencv2/features2d.hpp>
#include <opencv2/core/utility.hpp>
#include "bounded_cv.hpp"
#include <nlohmann/json.hpp>
#include <array>
#include <iostream>
#include <string>
namespace basalt {
void detectKeypointsExtracted(const Image<const uint16_t>&,KeypointsData&,int,int,const Eigen::aligned_vector<Eigen::Vector2d>&);
void detectKeypointsScalar(const Image<const uint16_t>&,KeypointsData&,int,int,const Eigen::aligned_vector<Eigen::Vector2d>&);
}
struct Input{std::string name;int rows,cols,stride,offset;std::vector<unsigned char> data;};
static Input image(std::string name,int rows,int cols,int stride=0,int offset=0){if(!stride)stride=cols;return {name,rows,cols,stride,offset,std::vector<unsigned char>(size_t(stride)*size_t(rows+8)+offset)};}
static void texture(Input& v,unsigned seed){for(int y=0;y<v.rows;++y)for(int x=0;x<v.cols;++x)v.data[v.offset+y*v.stride+x]=((unsigned(x/5)*73856093u^unsigned(y/5)*19349663u^seed)%220)+15;}
static bool same(const std::vector<cv::KeyPoint>& a,const std::vector<walkthu_bounded_cv::KeyPoint>& b){if(a.size()!=b.size())return false;for(size_t i=0;i<a.size();++i)if(a[i].pt.x!=b[i].pt.x||a[i].pt.y!=b[i].pt.y||a[i].size!=b[i].size||a[i].angle!=b[i].angle||a[i].response!=b[i].response||a[i].octave!=b[i].octave||a[i].class_id!=b[i].class_id)return false;return true;}
static bool same(const basalt::KeypointsData&a,const basalt::KeypointsData&b){if(a.corners.size()!=b.corners.size()||a.corner_angles!=b.corner_angles||a.corner_descriptors!=b.corner_descriptors)return false;for(size_t i=0;i<a.corners.size();++i)if(a.corners[i].x()!=b.corners[i].x()||a.corners[i].y()!=b.corners[i].y())return false;return true;}
int main(){
 using Json=nlohmann::json;std::vector<Input> inputs;
 for(unsigned seed:{0u,193u}){auto v=image("seeded-"+std::to_string(seed),240,320);texture(v,seed);inputs.push_back(std::move(v));}
 inputs.push_back(image("empty",240,320));auto frozen=image("frozen-repeat",240,320);texture(frozen,0);inputs.push_back(frozen);inputs.push_back(frozen);
 auto tied=image("tied-corners",240,320);std::fill(tied.data.begin(),tied.data.end(),128);const int ring[16][2]={{0,3},{1,3},{2,2},{3,1},{3,0},{3,-1},{2,-2},{1,-3},{0,-3},{-1,-3},{-2,-2},{-3,-1},{-3,0},{-3,1},{-2,2},{-1,3}};
 for(int y=20;y<220;y+=20)for(int x=20;x<300;x+=20){tied.data[y*tied.stride+x]=0;for(const auto&p:ring)tied.data[(y+p[1])*tied.stride+x+p[0]]=255;}inputs.push_back(std::move(tied));
 auto edge=image("edge-border",40,40);texture(edge,71);inputs.push_back(std::move(edge));auto crop=image("stride-crop",240,320,352,5*352+7);texture(crop,0);inputs.push_back(std::move(crop));for(int side:{6,7}){auto v=image("small-border-"+std::to_string(side),side,side,side+9);texture(v,13);inputs.push_back(std::move(v));}
 const bool defaultOptimized=cv::useOptimized();Json failures=Json::array();size_t fastChecks=0,gridChecks=0;
 for(const bool optimized:{defaultOptimized,false}){
  cv::setUseOptimized(optimized);
  for(size_t index=0;index<inputs.size();++index){const auto& v=inputs[index];cv::Mat actual(v.rows,v.cols,CV_8UC1,const_cast<unsigned char*>(v.data.data()+v.offset),v.stride);walkthu_bounded_cv::Mat adapted(v.rows,v.cols,v.stride,v.data.data()+v.offset,v.data.size()-v.offset);
   for(int threshold:{40,20,10,5})for(bool nonmax:{true,false}){std::vector<cv::KeyPoint>a;std::vector<walkthu_bounded_cv::KeyPoint>b;cv::FAST(actual,a,threshold,nonmax);walkthu_bounded_cv::FAST(adapted,b,threshold,nonmax);++fastChecks;if(!same(a,b))failures.push_back(Json{{"check","ordered-FAST-fields"},{"input",index},{"optimized",optimized},{"threshold",threshold},{"nonmax",nonmax},{"actual_count",a.size()},{"scalar_count",b.size()}});}
   if(v.rows==240&&v.cols==320){basalt::ManagedImage<uint16_t> source(v.cols,v.rows);for(int y=0;y<v.rows;++y)for(int x=0;x<v.cols;++x)source(x,y)=uint16_t(v.data[v.offset+y*v.stride+x])*256;
    basalt::Image<const uint16_t> view(source.ptr,source.w,source.h,source.pitch);
    for(const bool occupied:{false,true}){Eigen::aligned_vector<Eigen::Vector2d> current;if(occupied){current.emplace_back(25,25);current.emplace_back(65,65);}basalt::KeypointsData a,b,c;basalt::detectKeypoints(view,a,40,1,current);basalt::detectKeypointsExtracted(view,b,40,1,current);basalt::detectKeypointsScalar(view,c,40,1,current);gridChecks+=2;if(!same(a,b))failures.push_back(Json{{"check","exact-Basalt-extraction"},{"input",index},{"optimized",optimized},{"occupied",occupied}});if(!same(a,c))failures.push_back(Json{{"check","Basalt-scalar-FAST"},{"input",index},{"optimized",optimized},{"occupied",occupied},{"actual_count",a.corners.size()},{"scalar_count",c.corners.size()}});}
   }
  }
 }
 cv::setUseOptimized(defaultOptimized);std::cout<<Json{{"passed",failures.empty()},{"fast_comparisons",fastChecks},{"grid_comparisons",gridChecks},{"default_optimized",defaultOptimized},{"failures",failures},{"native_qualified_positions",0},{"scope","authored-samples-only-not-universal-equivalence-or-WASM-proof"}}.dump()<<'\n';return failures.empty()?0:1;
}
