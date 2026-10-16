// Original Walkthu code. MIT; see ../LICENSE.
#pragma once
#include <algorithm>
#include <cmath>
#include <cstddef>
#include <cstdint>
#include <cstring>
#include <type_traits>
#include <vector>
namespace walkthu_continuity {
// Explicit finite scalar fields only, never struct padding, pointers or hashes.
// This is a trial-state witness, not a full-frame rollback/physical certificate.
struct Snapshot {
  static constexpr size_t cap = 1024 * 1024;
  std::vector<unsigned char> bytes;
  bool complete = true;
  template<class T> void put(const T& value) {
    static_assert(std::is_arithmetic<T>::value, "scalar only");
    if (!complete) return;
    if (std::is_floating_point<T>::value && !std::isfinite(value)) { complete = false; return; }
    if (sizeof(T) > cap - bytes.size()) { complete = false; return; }
    const auto* p = reinterpret_cast<const unsigned char*>(&value);
    bytes.insert(bytes.end(), p, p + sizeof(T));
  }
  template<class Matrix> void matrix(const Matrix& value) {
    put(int64_t(value.rows())); put(int64_t(value.cols()));
    for (int r = 0; r < value.rows(); ++r)
      for (int c = 0; c < value.cols(); ++c) put(value(r,c));
  }
  template<class Pose> void pose(const Pose& value) {
    // Preserve actual stored quaternion/translation coefficients; do not rebuild
    // an equivalent matrix or canonicalize signed zero for this equality check.
    for (int i = 0; i < 7; ++i) put(value.data()[i]);
  }
  template<class State> void state(const State& value) {
    put(value.t_ns); pose(value.T_w_i); matrix(value.vel_w_i);
    matrix(value.bias_gyro); matrix(value.bias_accel);
  }
  bool equals(const Snapshot& other) const {
    return complete && other.complete && bytes == other.bytes;
  }
};
template<class States, class Poses, class Database>
Snapshot capture(const States& states, const Poses& poses, const Database& database) {
  Snapshot result;
  if (states.size() > 64 || poses.size() > 64 || database.numLandmarks() > 4096) {
    result.complete = false; return result;
  }
  result.put(uint64_t(states.size()));
  for (const auto& kv : states) {
    result.put(kv.first); result.put(kv.second.isLinearized());
    result.matrix(kv.second.getDelta()); result.state(kv.second.getStateLin());
    result.state(kv.second.getState());
    if (!result.complete) return result;
  }
  result.put(uint64_t(poses.size()));
  for (const auto& kv : poses) {
    result.put(kv.first); result.put(kv.second.getT_ns());
    result.put(kv.second.isLinearized()); result.matrix(kv.second.getDelta());
    result.pose(kv.second.getPoseLin()); result.pose(kv.second.getPose());
    if (!result.complete) return result;
  }
  std::vector<uint64_t> ids;
  for (const auto& kv : database.getLandmarks()) ids.push_back(kv.first);
  std::sort(ids.begin(), ids.end()); result.put(uint64_t(ids.size()));
  for (const auto id : ids) {
    const auto& lm = database.getLandmark(id);
    result.put(id); result.matrix(lm.direction); result.put(lm.inv_dist);
    result.put(lm.host_kf_id.frame_id); result.put(lm.host_kf_id.cam_id);
    // Observation identity/coordinates must also remain unchanged during a trial.
    result.put(uint64_t(lm.obs.size()));
    if (lm.obs.size() > 4096) { result.complete = false; return result; }
    for (const auto& obs : lm.obs) {
      result.put(obs.first.frame_id); result.put(obs.first.cam_id); result.matrix(obs.second);
      if (!result.complete) return result;
    }
  }
  return result;
}
}  // namespace walkthu_continuity
