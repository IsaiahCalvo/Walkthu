// Original Walkthu read-only helper, included only in the observer CPP copy.
// This is metadata association, never an inlier/uncertainty/health certificate.
namespace {
template <class Database, class Measurement>
void walkthuObserveCurrentGraph(const void* owner, int64_t target_ns,
                               int32_t phase, const Database& database,
                               const Measurement& measurement) {
  if (!walkthu_basalt_support_graph_v1) return;
  constexpr size_t limit = 4096;
  std::vector<uint32_t> cameras, ids, host_cameras;
  std::vector<int64_t> hosts;
  cameras.reserve(limit); ids.reserve(limit);
  host_cameras.reserve(limit); hosts.reserve(limit);
  uint64_t total = 0, associated = 0, invalid = 0, dropped = 0;
  for (size_t camera = 0; camera < measurement.observations.size(); ++camera) {
    for (const auto& observation : measurement.observations[camera]) {
      ++total;
      if (observation.first > uint64_t(INT32_MAX) || camera > UINT32_MAX) {
        ++invalid; continue;
      }
      const int internal_id = static_cast<int>(observation.first);
      if (!database.landmarkExists(internal_id)) continue;
      const auto& host = database.getLandmark(internal_id).host_kf_id;
      if (host.frame_id < 0 || host.frame_id > target_ns ||
          host.cam_id > UINT32_MAX ||
          host.cam_id >= measurement.observations.size()) {
        ++invalid; continue;
      }
      ++associated;
      if (ids.size() == limit) { ++dropped; continue; }
      cameras.push_back(static_cast<uint32_t>(camera));
      ids.push_back(static_cast<uint32_t>(internal_id));
      hosts.push_back(host.frame_id);
      host_cameras.push_back(static_cast<uint32_t>(host.cam_id));
    }
  }
  walkthu_basalt_support_graph_v1(
      owner, target_ns, phase, cameras.data(), ids.data(), hosts.data(),
      host_cameras.data(), ids.size(), total, associated, invalid, dropped,
      database.numLandmarks(), database.numObservations());
}
}  // namespace
