// MIT observer. Uses original BSD3 computeRelPose/linearizePoint without edits.
namespace {
template<class Estimator, class Measurement>
void walkthuObserveCurrentReprojection(const Estimator& estimator,
    const void* owner, int64_t target_ns, uint32_t phase,
    const Measurement& measurement) noexcept {
  if (!walkthu_basalt_current_reprojection_v1) return;
  WalkthuResidualPhaseV1 header{};
  header.abi_version = 1;
  try {
    constexpr size_t cap = 4096;
    if (measurement.observations.size() > 8) {
      header.helper_flags = 1;  // Camera bound, total source denominator unknown.
      walkthu_basalt_current_reprojection_v1(owner,target_ns,phase,&header,nullptr,0);
      return;
    }
    header.camera_count = static_cast<uint32_t>(measurement.observations.size());
    header.huber_transition_px = static_cast<double>(estimator.huber_thresh);
    header.observation_stddev_px = static_cast<double>(estimator.obs_std_dev);
    if (!std::isfinite(header.huber_transition_px) || header.huber_transition_px <= 0 ||
        !std::isfinite(header.observation_stddev_px) || header.observation_stddev_px <= 0)
      header.helper_flags |= 8;
    for (const auto& observations : measurement.observations) {
      if (observations.size() > UINT64_MAX-header.source_keys) {
        header.helper_flags |= 2;
        walkthu_basalt_current_reprojection_v1(owner,target_ns,phase,&header,nullptr,0);
        return;
      }
      header.source_keys += observations.size();
    }
    std::vector<WalkthuResidualKeyV1> keys;
    keys.reserve(static_cast<size_t>(std::min<uint64_t>(header.source_keys,cap)));
    using Scalar = std::decay_t<decltype(estimator.obs_std_dev)>;
    using Mat4 = Eigen::Matrix<Scalar,4,4>;
    using Vec2 = Eigen::Matrix<Scalar,2,1>;
    for (size_t camera=0; camera<measurement.observations.size() && keys.size()<cap; ++camera) {
      const basalt::TimeCamId current(target_ns,camera);
      for (const auto& observation : measurement.observations[camera]) {
        if (keys.size()==cap) break;
        WalkthuResidualKeyV1 key{};
        key.camera=static_cast<uint32_t>(camera); key.host_source_ns=-1;
        key.status=WALKTHU_INVALID_KEY;
        if (observation.first > uint64_t(INT32_MAX)) { keys.push_back(key); continue; }
        key.id=static_cast<uint32_t>(observation.first); key.id_known=1; // ID0 valid.
        key.status=WALKTHU_UNASSOCIATED;
        if (!estimator.lmdb.landmarkExists(static_cast<int>(key.id))) { keys.push_back(key); continue; }
        key.associated=1;
        const auto& landmark=estimator.lmdb.getLandmark(static_cast<int>(key.id));
        const auto stored=landmark.obs.find(current);
        key.stored_current=stored!=landmark.obs.end();
        const auto& host=landmark.host_kf_id;
        key.status=WALKTHU_INVALID_HOST;
        if (host.frame_id<0 || host.frame_id>target_ns || host.cam_id>UINT32_MAX) { keys.push_back(key); continue; }
        key.host_known=1; key.host_source_ns=host.frame_id; key.host_camera=static_cast<uint32_t>(host.cam_id);
        key.host_kind=host==current ? 1 : host.frame_id<target_ns ? 2 : 3;
        key.status=WALKTHU_STORED_CURRENT_ABSENT;
        // Never reattach the input measurement if marginalization removed it.
        if (stored==landmark.obs.end()) { keys.push_back(key); continue; }
        key.status=WALKTHU_INVALID_CALIBRATION;
        if (camera>=estimator.calib.intrinsics.size() || camera>=estimator.calib.T_i_c.size() ||
            camera>=estimator.calib.resolution.size() || host.cam_id>=estimator.calib.T_i_c.size() ||
            estimator.calib.resolution[camera][0]<=0 || estimator.calib.resolution[camera][1]<=0 ||
            !std::visit([](const auto& cam) { return cam.getParam().array().isFinite().all(); },
                        estimator.calib.intrinsics[camera].variant) ||
            !estimator.calib.T_i_c[camera].matrix().array().isFinite().all() ||
            !estimator.calib.T_i_c[host.cam_id].matrix().array().isFinite().all()) { keys.push_back(key); continue; }
        key.calibrated_width=static_cast<uint32_t>(estimator.calib.resolution[camera][0]);
        key.calibrated_height=static_cast<uint32_t>(estimator.calib.resolution[camera][1]);
        key.status=WALKTHU_MISSING_STATE;
        const auto poseExists=[&](int64_t source) {
          return estimator.frame_states.count(source) || estimator.frame_poses.count(source);
        };
        if (!poseExists(host.frame_id) || !poseExists(target_ns)) { keys.push_back(key); continue; }
        // The original getter aborts on missing state; both lookups were checked.
        const auto state_h=estimator.getPoseStateWithLin(host.frame_id);
        const auto state_t=estimator.getPoseStateWithLin(target_ns);
        key.status=WALKTHU_NONFINITE_STATE;
        if (!state_h.getPose().matrix().array().isFinite().all() ||
            !state_t.getPose().matrix().array().isFinite().all() ||
            !landmark.direction.array().isFinite().all() || !std::isfinite(landmark.inv_dist)) { keys.push_back(key); continue; }
        Mat4 transform;
        if (host==current) transform.setIdentity();
        else transform=basalt::computeRelPose(state_h.getPose(),estimator.calib.T_i_c[host.cam_id],
                                              state_t.getPose(),estimator.calib.T_i_c[camera]).matrix();
        if (!transform.array().isFinite().all()) { keys.push_back(key); continue; }
        Vec2 residual;
        const bool valid=std::visit([&](const auto& cam) {
          return basalt::linearizePoint(stored->second,landmark,transform,cam,residual);
        },estimator.calib.intrinsics[camera].variant);
        key.status=WALKTHU_INVALID_PROJECTION;
        if (!valid) { keys.push_back(key); continue; }
        key.status=WALKTHU_NONFINITE_RESIDUAL;
        if (!residual.array().isFinite().all()) { keys.push_back(key); continue; }
        const double norm=std::hypot(static_cast<double>(residual[0]),static_cast<double>(residual[1]));
        if (!std::isfinite(norm)) { keys.push_back(key); continue; }
        key.norm_px=norm; key.status=WALKTHU_FINITE_RESIDUAL;
        keys.push_back(key);
      }
    }
    header.dropped_keys=header.source_keys-keys.size();
    walkthu_basalt_current_reprojection_v1(owner,target_ns,phase,&header,keys.data(),keys.size());
  } catch (...) {
    // Diagnostics may become unavailable; never throw through the optimizer.
    header.helper_flags|=4;
    header.source_keys=0; header.dropped_keys=0;
    walkthu_basalt_current_reprojection_v1(owner,target_ns,phase,&header,nullptr,0);
  }
}
} // namespace
