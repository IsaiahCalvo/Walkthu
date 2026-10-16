// Original serial ROS-free audit driver; links the genuine upstream OpenVINS.
// No reference reader, synthetic state initialization or fitted origin exists here.
#include <algorithm>
#include <charconv>
#include <chrono>
#include <cmath>
#include <cstdint>
#include <fstream>
#include <iomanip>
#include <iostream>
#include <limits>
#include <locale>
#include <set>
#include <sstream>
#include <stdexcept>
#include <string>
#include <vector>
#include "core/VioManager.h"
#include "core/VioManagerOptions.h"
#include "state/State.h"
#include "track/TrackBase.h"
#include "utils/walkthu_imu_observer.h"

namespace {
std::int64_t integer(const std::string &text) {
  std::int64_t result = 0;
  auto parsed = std::from_chars(text.data(), text.data() + text.size(), result);
  if (text.empty() || parsed.ec != std::errc() || parsed.ptr != text.data() + text.size() || result < 0)
    throw std::runtime_error("invalid exact integer clock");
  return result;
}
double scalar(const std::string &text) {
  std::size_t end = 0;
  double result = std::stod(text, &end);
  if (end != text.size() || !std::isfinite(result)) throw std::runtime_error("invalid sensor scalar");
  return result;
}
std::vector<std::string> fields(const std::string &line) {
  std::vector<std::string> result;
  std::istringstream input(line);
  std::string value;
  while (std::getline(input, value, '\t')) result.push_back(value);
  return result;
}
std::int64_t host_ns() {
  return std::chrono::duration_cast<std::chrono::nanoseconds>(
      std::chrono::steady_clock::now().time_since_epoch()).count();
}
double relative(std::int64_t ns, std::int64_t epoch) {
  if (ns < epoch || ns - epoch > 120000000000LL) throw std::runtime_error("clock outside bounded source epoch");
  return static_cast<double>(ns - epoch) * 1e-9;
}
struct Imu { std::int64_t ns; ov_core::ImuData measurement; };
struct Camera { std::int64_t ns; std::string path; };
std::vector<Imu> read_imu(const std::string &path, std::int64_t epoch) {
  std::ifstream input(path);
  if (!input) throw std::runtime_error("missing staged inertial input");
  std::vector<Imu> rows;
  std::string line;
  while (std::getline(input, line)) {
    auto row = fields(line);
    if (row.size() != 7 || rows.size() >= 100000) throw std::runtime_error("invalid bounded inertial row");
    Imu value;
    value.ns = integer(row[0]);
    if (!rows.empty() && value.ns <= rows.back().ns) throw std::runtime_error("nonincreasing inertial clock");
    value.measurement.timestamp = relative(value.ns, epoch);
    for (int k = 0; k < 3; ++k) {
      value.measurement.wm(k) = scalar(row[k + 1]);
      value.measurement.am(k) = scalar(row[k + 4]);
    }
    rows.push_back(value);
  }
  if (rows.size() < 2) throw std::runtime_error("insufficient inertial input");
  return rows;
}
std::vector<Camera> read_cameras(const std::string &path, std::int64_t epoch) {
  std::ifstream input(path);
  if (!input) throw std::runtime_error("missing staged camera input");
  std::vector<Camera> rows;
  std::string line;
  while (std::getline(input, line)) {
    auto row = fields(line);
    if (row.size() != 2 || rows.size() >= 601) throw std::runtime_error("invalid bounded camera row");
    Camera value{integer(row[0]), row[1]};
    relative(value.ns, epoch);
    if (value.path.empty() || (!rows.empty() && value.ns <= rows.back().ns)) throw std::runtime_error("invalid camera identity");
    rows.push_back(value);
  }
  if (rows.size() != 601) throw std::runtime_error("camera denominator must be exactly 601");
  return rows;
}
class ObservedManager : public ov_msckf::VioManager {
public:
  explicit ObservedManager(ov_msckf::VioManagerOptions &params) : VioManager(params) {}
  std::vector<std::size_t> ids() { return trackFEATS->get_last_ids().at(0); }
  std::vector<cv::KeyPoint> points() { return trackFEATS->get_last_obs().at(0); }
};
void check_options(ov_msckf::VioManagerOptions &params, double fraction, bool refine) {
  if (!(fraction == 0.25 || fraction == 0.5 || fraction == 1.0)) throw std::runtime_error("undeclared seed");
  Eigen::Matrix<double, 8, 1> expected;
  expected << fraction * 512, fraction * 512, 255.5, 255.5, 0, 0, 0, 0;
  if (params.camera_intrinsics.size() != 1 || params.init_options.camera_intrinsics.size() != 1 ||
      params.camera_intrinsics.at(0)->get_value() != expected ||
      params.init_options.camera_intrinsics.at(0)->get_value() != expected)
    throw std::runtime_error("manager OR initializer retained unsupplied camera intrinsics");
  if (params.state_options.do_calib_camera_intrinsics != refine || params.state_options.do_calib_camera_pose ||
      params.state_options.do_calib_camera_timeoffset || params.state_options.num_cameras != 1 ||
      params.init_options.init_dyn_use || params.use_stereo || params.downsample_cameras ||
      params.use_multi_threading_subs || params.use_multi_threading_pubs || params.num_opencv_threads != 1 ||
      !params.use_mask || params.masks.at(0).size() != cv::Size(512, 512) || params.try_zupt)
    throw std::runtime_error("frozen experiment options not respected");
}
template <class Derived> void array(std::ostream &out, const Eigen::MatrixBase<Derived> &v) {
  out << '[';
  for (int r = 0; r < v.rows(); ++r) for (int c = 0; c < v.cols(); ++c) {
    if (r || c) out << ',';
    if (std::isfinite(v(r, c))) out << v(r, c); else out << "null";
  }
  out << ']';
}
}

int main(int argc, char **argv) {
  try {
    std::locale::global(std::locale::classic());
    // No sensor path exists in the smoke mode. Both actual upstream parsers
    // load guessed YAML and are asserted BEFORE constructing the estimator.
    bool smoke = argc == 5 && std::string(argv[1]) == "--smoke";
    if (!smoke && argc != 9) throw std::runtime_error("invalid driver arguments");
    std::string config = argv[smoke ? 2 : 1];
    double fraction = scalar(argv[smoke ? 3 : 6]);
    std::string mode = argv[smoke ? 4 : 7];
    if (mode != "refine" && mode != "frozen") throw std::runtime_error("invalid calibration mode");
    bool refine = mode == "refine";
    ov_core::Printer::setPrintLevel("SILENT");
    auto parser = std::make_shared<ov_core::YamlParser>(config);
    ov_msckf::VioManagerOptions params;
    params.print_and_load(parser);
    if (!parser->successful()) throw std::runtime_error("original option parser incomplete");
    check_options(params, fraction, refine);
    if (smoke) {
      std::cout << "{\"manager_and_initializer_guessed_K\":true,\"no_sensors_opened\":true}\n";
      return 0;
    }
    std::int64_t epoch = integer(argv[5]);
    auto imus = read_imu(argv[2], epoch);
    auto cameras = read_cameras(argv[3], epoch);
    if (std::string(argv[8]) != "source-clock-relative-seconds-only") throw std::runtime_error("clock contract absent");
    std::ofstream output(argv[4], std::ios::out | std::ios::trunc);
    if (!output) throw std::runtime_error("missing reserved observation output");
    output << std::setprecision(17);
    ObservedManager manager(params);
    std::size_t next_imu = 0;
    std::set<std::size_t> previous_ids;
    for (std::size_t query = 0; query < cameras.size(); ++query) {
      const auto &camera = cameras[query];
      // Ingest through the first raw bracket after the camera target. Any
      // later bracket used by original interpolation is actual consumption,
      // retained by source hooks, not labelled target-time-only causality.
      while (next_imu < imus.size() && (!next_imu || imus[next_imu - 1].ns <= camera.ns)) {
        const auto &row = imus[next_imu];
        auto inserted = walkthu_audit::observation().ingested.emplace(
            row.measurement.timestamp, walkthu_audit::RawIdentity{row.ns, next_imu});
        if (!inserted.second) throw std::runtime_error("relative-clock identity collision");
        manager.feed_measurement_imu(row.measurement);
        ++next_imu;
        if (row.ns > camera.ns) break;
      }
      if (!next_imu || imus[next_imu - 1].ns <= camera.ns) throw std::runtime_error("missing actual future bracket");
      cv::Mat original = cv::imread(camera.path, cv::IMREAD_UNCHANGED);
      if (original.type() != CV_16UC1 || original.rows != 512 || original.cols != 512)
        throw std::runtime_error("source image must be original 512x512 uint16 grayscale");
      cv::Mat image(512, 512, CV_8UC1);
      for (int y = 0; y < 512; ++y) for (int x = 0; x < 512; ++x)
        image.at<std::uint8_t>(y, x) = static_cast<std::uint8_t>(original.at<std::uint16_t>(y, x) / 256);
      ov_core::CameraData packet;
      packet.timestamp = relative(camera.ns, epoch);
      packet.sensor_ids = {0}; packet.images = {image}; packet.masks = {params.masks.at(0)};
      manager.feed_measurement_camera(packet);
      auto emitted = host_ns();
      auto ids = manager.ids();
      auto points = manager.points();
      if (ids.size() != points.size()) throw std::runtime_error("tracker identity/point counts differ");
      std::set<std::size_t> unique(ids.begin(), ids.end());
      bool unique_ids = unique.size() == ids.size();
      std::size_t shared = 0;
      for (auto id : unique) if (previous_ids.count(id)) ++shared;
      double minx = 512, miny = 512, maxx = 0, maxy = 0;
      bool valid_points = true;
      for (const auto &point : points) {
        double x = point.pt.x, y = point.pt.y;
        valid_points = valid_points && std::isfinite(x) && std::isfinite(y) && x >= 0 && x < 512 && y >= 0 && y < 512;
        minx = std::min(minx, x); miny = std::min(miny, y);
        maxx = std::max(maxx, x); maxy = std::max(maxy, y);
      }
      double bbox = points.empty() ? 0 : (maxx - minx) * (maxy - miny) / (512.0 * 512.0);
      auto state = manager.get_state();
      auto k = state->_cam_intrinsics.at(0)->value();
      bool initialized = manager.initialized();
      auto rotation = state->_imu->Rot();
      bool proper_rotation = rotation.allFinite() &&
          (rotation * rotation.transpose() - Eigen::Matrix3d::Identity()).norm() <= 1e-6 &&
          std::abs(rotation.determinant() - 1) <= 1e-6;
      bool valid_state = initialized && state->_imu->value().allFinite() && k.allFinite() && k(0) > 0 && k(1) > 0 &&
                         proper_rotation && state->_timestamp == packet.timestamp;
      auto &observation = walkthu_audit::observation();
      std::int64_t maximum_ns = -1, maximum_gap = 0, prior_ns = -1;
      for (auto index : observation.consumed) {
        auto ns = imus.at(index).ns;
        if (prior_ns >= 0) maximum_gap = std::max(maximum_gap, ns - prior_ns);
        maximum_ns = std::max(maximum_ns, ns); prior_ns = ns;
      }
      output << "{\"query\":" << query << ",\"camera_source_ns\":\"" << camera.ns
             << "\",\"source_epoch_ns\":\"" << epoch << "\",\"relative_seconds\":" << packet.timestamp
             << ",\"revision\":0,\"initialized\":" << (initialized ? "true" : "false")
             << ",\"state_contract_finite\":" << (valid_state ? "true" : "false")
             << ",\"current_ids\":" << unique.size() << ",\"shared_ids\":" << shared
             << ",\"identity_unique\":" << (unique_ids ? "true" : "false")
             << ",\"pixels_valid\":" << (valid_points ? "true" : "false") << ",\"bbox_fraction\":";
      if (valid_points && std::isfinite(bbox)) output << bbox; else output << "null";
      output << ",\"ingested_imu_count\":" << next_imu << ",\"consumed_imu_count\":" << observation.consumed.size()
             << ",\"consumed_mapping_unknown\":" << (observation.unmapped ? "true" : "false")
             << ",\"consumed_max_ns\":";
      if (maximum_ns < 0) output << "null"; else output << '"' << maximum_ns << '"';
      output << ",\"consumed_max_gap_ns\":\"" << maximum_gap << "\",\"emitted_host_steady_ns\":\"" << emitted
             << "\",\"receipt_host_steady_ns\":\"" << host_ns() << "\",\"K\":";
      array(output, k);
      output << ",\"p_IinG\":";
      if (valid_state) array(output, state->_imu->pos()); else output << "null";
      output << ",\"R_ItoG_row_major\":";
      if (valid_state) array(output, state->_imu->Rot().transpose()); else output << "null";
      output << ",\"native_acquisition_qualified\":false,\"physical_carry_qualified\":false}\n";
      output.flush();
      if (!output) throw std::runtime_error("observation write failed");
      previous_ids = std::move(unique);
    }
    return 0;
  } catch (const std::exception &) {
    // Do not copy raw filenames/sensor payloads into shared error reports.
    std::cerr << "OpenVINS audit driver rejected input or failed; retain local receipt\n";
    return 2;
  }
}
