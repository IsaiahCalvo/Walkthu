#include "walkthu_imu_observer.h"

namespace walkthu_audit {
Observation &observation() { static Observation value; return value; }
void observe_raw_imu(double timestamp) {
  auto &value = observation();
  auto found = value.ingested.find(timestamp);
  if (found == value.ingested.end()) value.unmapped = true;
  else value.consumed.insert(found->second.ordinal);
}
}
