#include "walkthu_innovation_observer.h"
#include <cerrno>
#include <cmath>
#include <cstdlib>
#include <fcntl.h>
#include <iomanip>
#include <limits>
#include <mutex>
#include <set>
#include <sstream>
#include <stdexcept>
#include <unistd.h>

namespace walkthu_innovation {
namespace {
constexpr std::size_t MAX_BYTES = 64 * 1024 * 1024, MAX_LINE = 512 * 1024;
constexpr std::size_t MAX_UPDATES = 2048, MAX_CAMERAS = 601, MAX_GATES = 512;
constexpr int MAX_ROWS = 128, MAX_COLUMNS = 128;
std::mutex lock;
SerialCaptureOwner owner;
int descriptor = -1;
bool failed = false, camera_open = false, finished = false;
std::size_t bytes = 0, cameras = 0, updates = 0, camera_updates = 0;
std::int64_t target = -1, bracket = -1;

void emit(const std::string &body) {
  if (descriptor < 0 || finished || body.size() + 1 > MAX_LINE || bytes + body.size() + 1 > MAX_BYTES)
    throw std::runtime_error("Diagnostic stream unavailable or bounded cap exceeded");
  std::string line = body + "\n";
  std::size_t written = 0;
  while (written < line.size()) {
    auto count = ::write(descriptor, line.data() + written, line.size() - written);
    if (count < 0 && errno == EINTR) continue;
    if (count <= 0) throw std::runtime_error("Diagnostic stream write failed");
    written += static_cast<std::size_t>(count);
  }
  bytes += line.size();
}
std::ostringstream packet(const char *kind) {
  std::ostringstream text;
  text << std::setprecision(17) << "{\"schema\":\"walkthu-openvins-innovation-v1\",\"type\":\"" << kind << "\"";
  return text;
}
void scalar(std::ostream &stream, double value) {
  if (std::isfinite(value)) stream << value;
  else stream << "null";
}
void context(std::ostream &stream, std::size_t query) {
  stream << ",\"query\":" << query << ",\"camera_source_ns\":\"" << target
         << "\",\"required_raw_bracket_ns\":\"" << bracket << "\"";
}
}

void start() {
  std::lock_guard<std::mutex> guard(lock);
  const char *name = std::getenv("WALKTHU_INNOVATION_DIAGNOSTIC_PATH");
  std::string path = name ? name : "";
  const std::string prefix = "/workspace/scratch/openvins-innovation-external/";
  if (descriptor >= 0 || finished || path.compare(0, prefix.size(), prefix) || path.find("/../") != std::string::npos)
    throw std::runtime_error("Fresh external diagnostic output is required");
  descriptor = ::open(path.c_str(), O_WRONLY | O_CREAT | O_EXCL | O_NOFOLLOW, 0600);
  if (descriptor < 0) throw std::runtime_error("Fresh diagnostic output unavailable");
  owner.start_driver();
  auto text = packet("start");
  text << ",\"expected_cameras\":601,\"max_updates\":2048,\"max_bytes\":67108864,"
          "\"distortion_parameterization\":\"original configured eight-vector prior; not inferred\","
          "\"global_observability_certificate\":false,\"seed_selected\":null,\"native_qualified_positions\":0}";
  emit(text.str());
}

void register_engine(const std::shared_ptr<ov_msckf::State> &state) {
  std::lock_guard<std::mutex> guard(lock);
  owner.register_engine(state);
}

void begin_camera(std::size_t query, std::int64_t camera_ns, std::int64_t raw_bracket_ns) {
  std::lock_guard<std::mutex> guard(lock);
  if (failed || camera_open || query != cameras || query >= MAX_CAMERAS || camera_ns <= target || raw_bracket_ns <= camera_ns)
    throw std::runtime_error("Sequential diagnostic source context unavailable");
  owner.begin_camera(query);
  target = camera_ns; bracket = raw_bracket_ns; camera_updates = 0; camera_open = true;
  auto text = packet("camera_begin"); context(text, query); text << "}"; emit(text.str());
}

void end_camera() {
  std::lock_guard<std::mutex> guard(lock);
  if (failed || !camera_open) throw std::runtime_error("Diagnostic capture failed; retain unknown");
  owner.end_camera();
  auto text = packet("camera_end"); context(text, cameras);
  text << ",\"updates\":" << camera_updates << "}"; emit(text.str());
  camera_open = false; ++cameras;
}

void finish() {
  std::lock_guard<std::mutex> guard(lock);
  if (failed || camera_open || cameras != MAX_CAMERAS) throw std::runtime_error("Incomplete diagnostic capture");
  owner.finish();
  auto text = packet("finish"); text << ",\"cameras\":" << cameras << ",\"updates\":" << updates
       << ",\"native_qualified_positions\":0}";
  emit(text.str());
  if (::fsync(descriptor)) throw std::runtime_error("Diagnostic fsync failed");
  if (::close(descriptor)) throw std::runtime_error("Diagnostic close failed");
  descriptor = -1; finished = true;
}

Update::Update(const std::shared_ptr<ov_msckf::State> &state, std::size_t features) noexcept : state_(state), input_(features) {
  try {
    std::lock_guard<std::mutex> guard(lock);
    if (!camera_open || failed || updates >= MAX_UPDATES || features > MAX_GATES || !state) throw std::runtime_error("Diagnostic update cap/context");
    context_ = owner.bind(state);
    query_ = context_.query; update_ = updates++; ++camera_updates;
    intrinsic_ = state->_options.do_calib_camera_intrinsics;
    extrinsic_ = state->_options.do_calib_camera_pose;
    gates_.reserve(MAX_GATES);
  } catch (...) { std::lock_guard<std::mutex> guard(lock); failed = true; }
}

void Update::short_track() noexcept {
  std::lock_guard<std::mutex> guard(lock);
  if (failed || !owner.matches(context_)) { failed = true; return; }
  ++short_;
}

void Update::triangulation_failure() noexcept {
  std::lock_guard<std::mutex> guard(lock);
  if (failed || !owner.matches(context_)) { failed = true; return; }
  ++triangulation_;
}

void Update::gate(double nis, int dof, double threshold, bool rejected, bool finite_inputs) noexcept {
  try {
    std::lock_guard<std::mutex> guard(lock);
    if (failed || !owner.matches(context_)) { failed = true; return; }
    if (gates_.size() >= MAX_GATES) throw std::runtime_error("Innovation counter cap");
    gates_.push_back({nis, dof, threshold, rejected, finite_inputs});
  } catch (...) { std::lock_guard<std::mutex> guard(lock); failed = true; }
}

void Update::system(const Eigen::MatrixXd &H, double variance,
                    const std::vector<std::shared_ptr<ov_type::Type>> &order) noexcept {
  try {
    std::lock_guard<std::mutex> guard(lock);
    if (failed || !owner.matches(context_)) { failed = true; return; }
    if (H.rows() < 1 || H.rows() > MAX_ROWS || H.cols() < 1 || H.cols() > MAX_COLUMNS || !H.allFinite() ||
        !std::isfinite(variance) || variance <= 0 || !state_ || state_->_cam_intrinsics.size() != 1 ||
        state_->_calib_IMUtoCAM.size() != 1 || !state_->_cam_intrinsics.count(0) || !state_->_calib_IMUtoCAM.count(0)) {
      system_status_ = "unsupported-or-nonfinite-system"; return;
    }
    const char *intrinsic_names[] = {"fx", "fy", "cx", "cy", "d0", "d1", "d2", "d3"};
    const char *extrinsic_names[] = {"rx", "ry", "rz", "tx", "ty", "tz"};
    std::set<const ov_type::Type *> seen;
    std::ostringstream columns, matrix;
    columns << "["; matrix << std::setprecision(17) << "[";
    int offset = 0;
    for (const auto &var : order) {
      if (!var || var->size() <= 0 || !seen.insert(var.get()).second || offset + var->size() > H.cols())
        throw std::runtime_error("Column order mismatch");
      bool in = var.get() == state_->_cam_intrinsics.at(0).get();
      bool ex = var.get() == state_->_calib_IMUtoCAM.at(0).get();
      if ((in && (!intrinsic_ || var->size() != 8)) || (ex && (!extrinsic_ || var->size() != 6)))
        throw std::runtime_error("Inactive or malformed calibration block");
      for (int index = 0; index < var->size(); ++index) {
        if (offset++) columns << ",";
        columns << "{\"kind\":\"" << (in ? "intrinsic" : ex ? "extrinsic" : "nuisance")
                << "\",\"component\":\"" << (in ? intrinsic_names[index] : ex ? extrinsic_names[index] : "nuisance")
                << "\",\"camera_id\":" << (in || ex ? "0" : "null") << "}";
      }
    }
    if (offset != H.cols()) throw std::runtime_error("Jacobian column denominator mismatch");
    columns << "]";
    for (int row = 0; row < H.rows(); ++row) {
      if (row) matrix << ","; matrix << "[";
      for (int col = 0; col < H.cols(); ++col) { if (col) matrix << ","; matrix << H(row, col); }
      matrix << "]";
    }
    matrix << "]";
    columns_ = columns.str(); matrix_ = matrix.str(); variance_ = variance; system_status_ = "captured";
  } catch (...) { system_status_ = "invalid-column-order-or-capture"; }
}

Update::~Update() noexcept {
  try {
    std::lock_guard<std::mutex> guard(lock);
    if (failed || !camera_open || query_ != cameras || !owner.matches(context_)) throw std::runtime_error("Stale diagnostic update");
    auto text = packet("update"); context(text, query_);
    std::size_t rejected = 0; for (const auto &gate : gates_) rejected += gate.rejected;
    text << ",\"update\":" << update_ << ",\"active\":{\"intrinsic\":" << (intrinsic_ ? "true" : "false")
         << ",\"extrinsic\":" << (extrinsic_ ? "true" : "false") << "},\"counts\":{\"input_features\":" << input_
         << ",\"short_tracks\":" << short_ << ",\"triangulation_failures\":" << triangulation_
         << ",\"gate_evaluations\":" << gates_.size() << ",\"accepted\":" << gates_.size() - rejected
         << ",\"rejected\":" << rejected << "},\"gates\":[";
    for (std::size_t i = 0; i < gates_.size(); ++i) {
      if (i) text << ","; const auto &gate = gates_[i];
      text << "{\"dof\":" << gate.dof << ",\"nis\":"; scalar(text, gate.nis);
      text << ",\"threshold\":"; scalar(text, gate.threshold);
      text << ",\"upstream_rejected\":" << (gate.rejected ? "true" : "false")
           << ",\"inputs_finite\":" << (gate.finite_inputs ? "true" : "false") << "}";
    }
    text << "],\"system_status\":\"" << system_status_ << "\",\"sigma_pix_sq\":";
    scalar(text, variance_);
    text << ",\"columns\":" << (columns_.empty() ? "null" : columns_)
         << ",\"jacobian\":" << (matrix_.empty() ? "null" : matrix_)
         << ",\"upstream_llt_status_recorded\":false,\"target_time_publication\":false,"
            "\"source_to_session_clock_mapping\":null}";
    emit(text.str());
    owner.release(context_);
  } catch (...) { std::lock_guard<std::mutex> guard(lock); failed = true; }
}
}
