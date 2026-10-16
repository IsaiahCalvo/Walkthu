// Original C ABI/guards only. Numerical preintegration is unchanged pinned Basalt code.
#include <basalt/imu/preintegration.h>
#include <algorithm>
#include <cmath>
#include <cstdlib>
#include <cstdint>
#include <cstdio>
#include <cstring>
#include <limits>
#include <memory>
#include <string>

namespace {
std::unique_ptr<basalt::IntegratedImuMeasurement<double>> measurement;
int64_t watermark = 0;
bool valid = false;
bool prediction_valid = false;
char scratch[256] = {};
char watermark_text[32] = {};
double prediction[6] = {};
bool decimal(const char* text, int64_t& value) {
  if (!text || !*text || (text[0] == '0' && text[1])) return false;
  uint64_t total = 0; int length = 0;
  for (const unsigned char* p = reinterpret_cast<const unsigned char*>(text); *p; ++p) {
    if (++length > 19 || *p < '0' || *p > '9') return false;
    const uint64_t digit = *p - '0';
    if (total > (uint64_t(INT64_MAX) - digit) / 10) return false;
    total = total * 10 + digit;
  }
  value = int64_t(total); return true;
}
int fail(int reason) { valid = false; prediction_valid = false; return reason; }
}
extern "C" {
char* bp_scratch() { return scratch; }
int bp_reset(const char* origin) {
  valid = false; prediction_valid = false; measurement.reset();
  int64_t start;
  if (!decimal(origin, start)) return 1;
  measurement = std::make_unique<basalt::IntegratedImuMeasurement<double>>(start, Eigen::Vector3d::Zero(), Eigen::Vector3d::Zero());
  watermark = start; valid = true; return 0;
}
int bp_accept(const char* raw_ns, double ax, double ay, double az, double gx, double gy, double gz, const char* frame, const char* epoch) {
  if (!valid) return 6;
  int64_t target;
  if (!decimal(raw_ns, target)) return fail(1);
  if (target <= watermark || target - watermark > 100000000) return fail(2);
  if (!frame || !epoch || std::strcmp(frame, "authored-body") || std::strcmp(epoch, "authored-nanoseconds")) return fail(3);
  const Eigen::Vector3d accel(ax, ay, az), gyro(gx, gy, gz);
  if (!accel.allFinite() || !gyro.allFinite()) return fail(4);
  basalt::ImuData<double> input; input.t_ns = target; input.accel = accel; input.gyro = gyro;
  const Eigen::Vector3d covariance = Eigen::Vector3d::Constant(1e-6);
  measurement->integrate(input, covariance, covariance);
  watermark = target; prediction_valid = false; return 0;
}
int bp_predict() {
  if (!valid || !measurement) return 6;
  basalt::PoseVelState<double> initial, result;
  measurement->predictState(initial, Eigen::Vector3d(0, 0, -9.81), result);
  for (int i = 0; i < 3; ++i) { prediction[i] = result.T_w_i.translation()[i]; prediction[3+i] = result.vel_w_i[i]; }
  for (double x : prediction) if (!std::isfinite(x)) return fail(5);
  prediction_valid = true;
  return 0;
}
double bp_value(int index) { return valid && prediction_valid && index >= 0 && index < 6 ? prediction[index] : std::numeric_limits<double>::quiet_NaN(); }
const char* bp_watermark_decimal() {
  if (!valid) return nullptr;
  std::snprintf(watermark_text, sizeof(watermark_text), "%lld", static_cast<long long>(watermark)); return watermark_text;
}
}
#ifdef NATIVE_MAIN
int main() {
  int assertions = 0; double max_error = 0;
  auto check = [&](bool ok) { ++assertions; if (!ok) { std::fprintf(stderr, "Authored native component assertion %d failed\n", assertions); std::exit(1); } };
  const int64_t origin = INT64_C(1234567890123456789);
  std::printf("{\"evidence\":\"authored-component-only-not-VIO\",\"motion_cases\":[");
  for (int which = 0; which < 2; ++which) {
    check(bp_reset(std::to_string(origin).c_str()) == 0);
    for (int i = 1; i <= 200; ++i) check(bp_accept(std::to_string(origin + int64_t(i)*5000000).c_str(), which*2.0,0,9.81,0,0,0,"authored-body","authored-nanoseconds") == 0);
    check(bp_predict() == 0); check(std::strcmp(bp_watermark_decimal(), "1234567891123456789") == 0);
    std::printf("%s{\"x_acceleration\":%d,\"values\":[", which ? "," : "", which*2);
    for (int j=0;j<6;++j) {
      double expected = j == 0 ? which*1.0 : j == 3 ? which*2.0 : 0;
      max_error = std::max(max_error, std::abs(bp_value(j)-expected));
      check(std::abs(bp_value(j)-expected) < 1e-9); std::printf("%s%.17g", j ? "," : "", bp_value(j));
    }
    std::printf("],\"watermark\":\"%s\"}", bp_watermark_decimal());
  }
  int guard_cases=0; int guard_codes[13] = {};
  for (const char* bad : {"5000000", "4000000", "200000000", "-1", "01", "1.5", "9223372036854775808", "", "12345678901234567890"}) {
    check(bp_reset("0") == 0); check(bp_accept("5000000",0,0,9.81,0,0,0,"authored-body","authored-nanoseconds") == 0);
    const int code = bp_accept(bad,0,0,9.81,0,0,0,"authored-body","authored-nanoseconds");
    guard_codes[guard_cases] = code; check(code == (guard_cases < 3 ? 2 : 1)); check(bp_predict() != 0);
    check(bp_watermark_decimal() == nullptr); check(bp_accept("10000000",0,0,9.81,0,0,0,"authored-body","authored-nanoseconds") == 6); ++guard_cases;
  }
  for (int which=0;which<4;++which) {
    check(bp_reset("0") == 0);
    const int code = bp_accept("5000000",which==0?std::numeric_limits<double>::quiet_NaN():0,0,9.81,which==1?std::numeric_limits<double>::infinity():0,0,0,which==2?"wrong":"authored-body",which==3?"wrong":"authored-nanoseconds");
    guard_codes[guard_cases] = code; check(code == (which < 2 ? 4 : 3));
    check(bp_predict()!=0); check(bp_watermark_decimal()==nullptr); ++guard_cases;
  }
  std::printf("],\"assertions\":%d,\"guard_cases\":%d,\"guard_codes\":[",assertions,guard_cases);
  for (int i=0;i<guard_cases;++i)std::printf("%s%d",i?",":"",guard_codes[i]);
  std::printf("],\"maximum_analytic_error\":%.17g,\"metric_phone_qualification\":false}\n",max_error);
}
#endif
