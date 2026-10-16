template <class Scalar_>
void SqrtKeypointVioEstimator<Scalar_>::initialize(const Eigen::Vector3d& bg_,
                                                   const Eigen::Vector3d& ba_) {
  if (incremental) throw std::runtime_error("initialize requires a fresh estimator");
  if (!bg_.allFinite() || !ba_.allFinite())
    throw std::runtime_error("nonfinite incremental initialization bias");
  if (!out_state_queue || !out_state_queue->empty() || out_vis_queue || out_marg_queue)
    throw std::runtime_error("incremental requires an empty dedicated state queue only");
  out_state_queue->set_capacity(16);
  incremental = std::make_unique<IncrementalWorker>();
  incremental->bg = bg_.cast<Scalar>();
  incremental->ba = ba_.cast<Scalar>();
  incremental->accel_cov = calib.dicrete_time_accel_noise_std().array().square();
  incremental->gyro_cov = calib.dicrete_time_gyro_noise_std().array().square();
}

template <class Scalar_>
auto SqrtKeypointVioEstimator<Scalar_>::ingestIncrementalImu(
    const ImuData<double>::Ptr& source) -> InputStatus {
  if (!incremental || incremental->failed) return InputStatus::Invalid;
  auto& worker = *incremental;
  if (worker.closed) return InputStatus::Closed;
  auto invalid = [&] { worker.failed = true; return InputStatus::Invalid; };
  if (!source || source->t_ns < 0 || !source->accel.allFinite() ||
      !source->gyro.allFinite()) return invalid();
  if (worker.last_ingested) {
    const auto& previous = *worker.last_ingested;
    if (source->t_ns == previous.t_ns) {
      if ((source->accel.array() == previous.accel.array()).all() &&
          (source->gyro.array() == previous.gyro.array()).all())
        return InputStatus::Duplicate;
      return invalid();
    }
    if (source->t_ns < previous.t_ns || source->t_ns - previous.t_ns > 100000000)
      return invalid();
  }
  if (imu_data_queue.size() >= 300) return invalid();
  auto owned = std::make_shared<ImuData<double>>(*source);
  imu_data_queue.push(owned);
  if (worker.oldest_ingested < 0) worker.oldest_ingested = source->t_ns;
  // Keep this raw snapshot separate: pop/calibration may mutate queued data.
  worker.last_ingested = std::make_shared<ImuData<double>>(*source);
  return InputStatus::Accepted;
}

template <class Scalar_>
auto SqrtKeypointVioEstimator<Scalar_>::pumpOneTarget(
    const OpticalFlowResult::Ptr& source) -> PumpStatus {
  if (!incremental || incremental->failed) return PumpStatus::Invalid;
  auto& worker = *incremental;
  if (worker.closed) return PumpStatus::Closed;
  auto invalid = [&] { worker.failed = true; return PumpStatus::Invalid; };
  if (!source || source->t_ns < 0 ||
      source->observations.size() != calib.intrinsics.size() ||
      source->observations.empty() || source->observations.size() > 2 ||
      source->input_images || source->pyramid_levels.size() > 2) return invalid();
  size_t total = 0;
  for (const auto& camera : source->observations) {
    if (camera.size() > 512) return invalid();
    total += camera.size();
  }
  if (total > 1024) return invalid();
  for (const auto& levels : source->pyramid_levels)
    if (levels.size() > 512) return invalid();
  for (size_t camera = 0; camera < source->observations.size(); ++camera) {
    for (const auto& point : source->observations[camera]) {
      const auto pixel = point.second.translation();
      if (point.first > 2147483647 || !point.second.matrix().allFinite() || pixel.x() < 0 ||
          pixel.y() < 0 || pixel.x() >= calib.resolution[camera].x() ||
          pixel.y() >= calib.resolution[camera].y()) return invalid();
    }
  }
  if (worker.prev_frame) {
    if (source->t_ns < worker.prev_frame->t_ns) return invalid();
    if (source->t_ns == worker.prev_frame->t_ns) {
      const auto& previous = worker.prev_frame->observations;
      for (size_t camera = 0; camera < previous.size(); ++camera) {
        if (source->observations[camera].size() != previous[camera].size())
          return invalid();
        for (const auto& point : source->observations[camera]) {
          const auto found = previous[camera].find(point.first);
          if (found == previous[camera].end() ||
              !(found->second.matrix().array() == point.second.matrix().array()).all())
            return invalid();
        }
      }
      return PumpStatus::Duplicate;
    }
    if (source->t_ns - worker.prev_frame->t_ns > 250000000) return invalid();
  }
  // Atomic availability preflight: no pop, calibration or integration before
  // strict IMU lookahead is present. Invalid/gapped inputs require fresh reset.
  if (!worker.last_ingested || worker.last_ingested->t_ns <= source->t_ns)
    return PumpStatus::WaitingImu;
  if (!worker.prev_frame && source->t_ns < worker.oldest_ingested) return invalid();
  if (out_state_queue->size() >= 16) return PumpStatus::WaitingOutput;
  auto curr_frame = std::make_shared<OpticalFlowResult>(*source);
  auto& prev_frame = worker.prev_frame;
  auto& data = worker.data;
  const auto& bg = worker.bg;
  const auto& ba = worker.ba;
  const auto& accel_cov = worker.accel_cov;
  const auto& gyro_cov = worker.gyro_cov;
  typename IntegratedImuMeasurement<Scalar>::Ptr meas;
  // Any exception/underflow after mutation permanently poisons this instance.
  worker.failed = true;
  if (!data) {
    data = popFromImuDataQueue();
    BASALT_ASSERT_MSG(data, "incremental preflight guaranteed first IMU");
    data->accel = calib.calib_accel_bias.getCalibrated(data->accel);
    data->gyro = calib.calib_gyro_bias.getCalibrated(data->gyro);
  }
  // BEGIN EXACT ORIGINAL ONE-TARGET NUMERICAL BODY
__ORIGINAL_BODY__
  // END EXACT ORIGINAL ONE-TARGET NUMERICAL BODY
  worker.failed = false;
  return PumpStatus::Emitted;
}

template <class Scalar_>
bool SqrtKeypointVioEstimator<Scalar_>::finishIncremental() {
  if (!incremental) return false;
  if (incremental->closed) return true;
  if (out_state_queue->size() >= 16) return false;
  incremental->closed = true;
  if (out_state_queue) out_state_queue->push(nullptr);
  finished = true;
  return true;
}
