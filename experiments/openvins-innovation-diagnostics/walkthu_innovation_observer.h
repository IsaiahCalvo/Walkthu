// Original diagnostic adapter; estimator/dependency licenses remain separate.
#pragma once
#include "capture_ownership.h"
#include "state/State.h"
#include <cstdint>
#include <memory>
#include <string>
#include <vector>

namespace walkthu_innovation {
void start();
void register_engine(const std::shared_ptr<ov_msckf::State> &state);
void begin_camera(std::size_t query, std::int64_t camera_ns, std::int64_t raw_bracket_ns);
void end_camera();
void finish();

class Update {
public:
  Update(const std::shared_ptr<ov_msckf::State> &state, std::size_t features) noexcept;
  Update(const Update &) = delete;
  Update &operator=(const Update &) = delete;
  ~Update() noexcept;
  void short_track() noexcept;
  void triangulation_failure() noexcept;
  void gate(double nis, int dof, double threshold, bool rejected, bool finite_inputs) noexcept;
  void system(const Eigen::MatrixXd &H, double sigma_pix_sq,
              const std::vector<std::shared_ptr<ov_type::Type>> &order) noexcept;
private:
  struct Gate { double nis; int dof; double threshold; bool rejected; bool finite_inputs; };
  std::shared_ptr<ov_msckf::State> state_;
  SerialCaptureOwner::Token context_;
  std::size_t query_ = 0, update_ = 0, input_ = 0, short_ = 0, triangulation_ = 0;
  bool intrinsic_ = false, extrinsic_ = false;
  std::vector<Gate> gates_;
  std::string columns_, matrix_, system_status_ = "no-accepted-system";
  double variance_ = 0;
};
}
