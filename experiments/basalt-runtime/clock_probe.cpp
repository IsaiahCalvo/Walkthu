// Authored synthetic input only. Original Basalt implementation is an external dependency.
#include <basalt/imu/preintegration.h>
#include <cmath>
#include <iostream>
#include <limits>
#include <optional>
#include <string>

class GuardedPreintegration {
 public:
  bool accept(int64_t timestamp, const Eigen::Vector3d& acceleration,
              const Eigen::Vector3d& gyro, const std::string& frame,
              const std::string& epoch) {
    if (frame != "authored-body" || epoch != "authored-nanoseconds" || timestamp <= watermark ||
        !acceleration.allFinite() || !gyro.allFinite() || timestamp-watermark > 100000000) {
      valid = false;
      return false;
    }
    watermark = timestamp;
    if (!valid) return false;
    basalt::ImuData<double> input;
    input.t_ns=timestamp;input.accel=acceleration;input.gyro=gyro;
    const Eigen::Vector3d covariance=Eigen::Vector3d::Constant(1e-6);
    measurement.integrate(input,covariance,covariance);
    return true;
  }
  std::optional<basalt::PoseVelState<double>> predict()const {
    if (!valid) return std::nullopt;
    basalt::PoseVelState<double> initial, result;
    measurement.predictState(initial,Eigen::Vector3d(0,0,-9.81),result);
    // Upstream predicts pose/velocity only; preserve the actual source target explicitly.
    result.t_ns=measurement.get_start_t_ns()+measurement.get_dt_ns();
    return result;
  }
  bool valid=true;
  int64_t watermark=0;
 private:
  basalt::IntegratedImuMeasurement<double> measurement{0,Eigen::Vector3d::Zero(),Eigen::Vector3d::Zero()};
};

int main() {
  int assertions=0;
  auto check=[&](bool condition){++assertions;if(!condition)throw std::runtime_error("Authored check failed");};
  double maximum_position_error=0,maximum_velocity_error=0;
  for (double x_accel : {0.0,2.0}) {
    GuardedPreintegration guard;
    for (int i=1;i<=200;++i)check(guard.accept(int64_t(i)*5000000,Eigen::Vector3d(x_accel,0,9.81),Eigen::Vector3d::Zero(),"authored-body","authored-nanoseconds"));
    auto result=guard.predict();check(result.has_value());check(result->t_ns==1000000000);
    maximum_position_error=std::max(maximum_position_error,(result->T_w_i.translation()-Eigen::Vector3d(x_accel*.5,0,0)).norm());
    maximum_velocity_error=std::max(maximum_velocity_error,(result->vel_w_i-Eigen::Vector3d(x_accel,0,0)).norm());
    check(maximum_position_error<1e-9);check(maximum_velocity_error<1e-9);
  }
  for (int which=0;which<6;++which) {
    GuardedPreintegration guard;check(guard.accept(5000000,Eigen::Vector3d(0,0,9.81),Eigen::Vector3d::Zero(),"authored-body","authored-nanoseconds"));
    const int64_t time=which==0?5000000:which==1?4000000:which==2?200000000:10000000;
    Eigen::Vector3d acceleration(0,0,9.81);
    if(which==3)acceleration[0]=std::numeric_limits<double>::quiet_NaN();
    check(!guard.accept(time,acceleration,Eigen::Vector3d::Zero(),which==4?"wrong-frame":"authored-body",which==5?"wrong-epoch":"authored-nanoseconds"));
    check(!guard.predict().has_value());
    check(!guard.accept(15000000,Eigen::Vector3d(0,0,9.81),Eigen::Vector3d::Zero(),"authored-body","authored-nanoseconds"));
  }
  std::cout<<"{\"assertions\":"<<assertions<<",\"samples_per_motion_case\":200,\"maximum_position_error_m\":"<<maximum_position_error<<",\"maximum_velocity_error_m_s\":"<<maximum_velocity_error<<",\"input\":\"authored-synthetic-only\",\"full_vio\":false}\n";
}
