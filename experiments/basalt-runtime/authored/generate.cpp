// Original Walkthu deterministic fixture generator; scoped MIT license.
// This process creates truth. The separate estimator executable cannot read it.
#include "common.h"
#include <algorithm>
#include <cmath>
#include <iostream>
#include <vector>
using Json=nlohmann::json;
const int64_t BASE=1000000000;

struct Motion {Sophus::SE3d pose;Eigen::Vector3d accel,gyro;};
Motion motion(double t) {
 const double u=std::max(0.,t-1.),s=std::sin(u),c=std::cos(u);
 const Eigen::Vector3d p(.2*(u-s),.1*(1-c)*(1-c),.05*(u-s));
 const auto rotation=Sophus::SO3d::exp(Eigen::Vector3d(0,0,.05*(u-s)));
 const Eigen::Vector3d acceleration(.2*s,.2*(s*s+(1-c)*c),.05*s);
 return {Sophus::SE3d(rotation,p),rotation.inverse()*(acceleration-Eigen::Vector3d(0,0,-9.81)),Eigen::Vector3d(0,0,.05*(1-c))};
}

template<class Function>
Eigen::Vector3d inverseCalibration(Function calibrated,const Eigen::Vector3d& desired) {
 const Eigen::Vector3d bias=calibrated(Eigen::Vector3d::Zero());
 Eigen::Matrix3d matrix;
 for(int i=0;i<3;++i)matrix.col(i)=calibrated(Eigen::Vector3d::Unit(i))-bias;
 if(!matrix.allFinite()||std::abs(matrix.determinant())<1e-9)throw std::runtime_error("Invalid affine calibration");
 const Eigen::Vector3d raw=matrix.inverse()*(desired-bias);
 if((calibrated(raw)-desired).norm()>1e-9)throw std::runtime_error("Calibration inversion failed");
 return raw;
}
Json vector(const Eigen::Vector3d& v){return Json::array({v.x(),v.y(),v.z()});}

int main(int argc,char**argv) {
 if(argc!=5)return 2;
 const std::string mode=argv[2];if(mode!="stereo"&&mode!="mono"&&mode!="empty")return 2;
 auto calibration=loadCalibration(argv[1],mode=="mono");
 std::vector<std::pair<int64_t,Json>> events;
 for(int i=0;i<=1201;++i){
  const int64_t t=BASE+int64_t(i)*5000000;auto state=motion((t-BASE)*1e-9);
  const auto accel=inverseCalibration([&](const Eigen::Vector3d& x){return calibration.calib_accel_bias.getCalibrated(x);},state.accel);
  const auto gyro=inverseCalibration([&](const Eigen::Vector3d& x){return calibration.calib_gyro_bias.getCalibrated(x);},state.gyro);
  events.emplace_back(t,Json{{"type","imu"},{"t_ns",t},{"accel",vector(accel)},{"gyro",vector(gyro)}});
 }
 std::vector<Eigen::Vector3d> landmarks;
 for(double z:{2.5,4.,6.})for(int iy=0;iy<7;++iy)for(int ix=0;ix<9;++ix)
  landmarks.push_back(calibration.T_i_c[0]*Eigen::Vector3d(.2*(ix-4)*z,.2*(iy-3)*z,z));
 std::ofstream truth(argv[4]);if(!truth)throw std::runtime_error("Truth output unavailable");
 size_t minimum=100000,total=0;
 for(int i=0;i<=120;++i){
  const int64_t t=BASE+2500000+int64_t(i)*50000000;auto state=motion((t-BASE)*1e-9);
  Json observations=Json::array();size_t count=0;
  for(size_t camera=0;camera<calibration.intrinsics.size();++camera){
   Json points=Json::array();const auto camera_world=(state.pose*calibration.T_i_c[camera]).inverse();
   if(mode!="empty")for(size_t id=0;id<landmarks.size();++id){
    const Eigen::Vector3d pc=camera_world*landmarks[id];Eigen::Vector4d homogeneous;homogeneous<<pc,1.;Eigen::Vector2d pixel;
    if(calibration.intrinsics[camera].project(homogeneous,pixel)&&pixel.allFinite()&&pixel.x()>=12&&pixel.y()>=12&&pixel.x()<calibration.resolution[camera].x()-12&&pixel.y()<calibration.resolution[camera].y()-12){points.push_back(Json::array({id,pixel.x(),pixel.y()}));++count;}
   }
   observations.push_back(points);
  }
  minimum=std::min(minimum,count);total+=count;
  events.emplace_back(t,Json{{"type","camera"},{"t_ns",t},{"capture_id",mode+"-camera-"+std::to_string(i)},{"observations",observations}});
  const auto q=state.pose.unit_quaternion();truth<<Json{{"t_ns",t},{"position",vector(state.pose.translation())},{"quaternion_wxyz",Json::array({q.w(),q.x(),q.y(),q.z()})}}.dump()<<'\n';
 }
 std::sort(events.begin(),events.end(),[](const auto&a,const auto&b){return a.first<b.first;});
 std::ofstream output(argv[3]);if(!output)throw std::runtime_error("Event output unavailable");
 output<<Json{{"type","metadata"},{"mode",mode},{"source_clock","authored-shared-nanoseconds"},{"clock_epoch","authored-clock-1"},{"frame_epoch","authored-initial-imu-world-1"},{"metric_units","m"},{"qualification","authored-simulation-only"},{"native_build",nullptr},{"sensor_to_host_mapping",nullptr}}.dump()<<'\n';
 for(const auto& row:events)output<<row.second.dump()<<'\n';
 std::cout<<Json{{"mode",mode},{"imu_events",1202},{"camera_events",121},{"world_landmarks",landmarks.size()},{"minimum_observations",minimum},{"total_observations",total},{"truth_supplied_to_candidate",false}}.dump()<<'\n';
}
