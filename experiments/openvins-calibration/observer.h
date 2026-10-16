// Original metadata-only observer. It never changes estimator measurements.
#pragma once
#include <cstdint>
#include <map>
#include <set>

namespace walkthu_audit {
struct RawIdentity { std::int64_t ns; std::uint64_t ordinal; };
struct Observation {
  std::map<double, RawIdentity> ingested;
  std::set<std::uint64_t> consumed;
  bool unmapped = false;
};
Observation &observation();
void observe_raw_imu(double timestamp);
}
