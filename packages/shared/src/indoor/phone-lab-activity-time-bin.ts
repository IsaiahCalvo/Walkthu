// SPDX-License-Identifier: MIT
import type { ActivityTimeBinInput } from "./activity-time-bin";
import type { PhoneLabObservation } from "./phone-lab";

const finite = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value);
const identifier = (value: unknown): value is string =>
  typeof value === "string" && value.length > 0 && value.length <= 128 && value.trim().length > 0;

/** Bridge the accepted API hypothesis without a seconds→milliseconds→seconds
 * roundtrip or an SI acceleration→g roundtrip. Cadence remains for the unchanged
 * candidate to check; receipt time is never a source-domain availability time. */
export function phoneLabExactActivityInput(observation: PhoneLabObservation,
  accelerationG: readonly number[], sampleIndex: number, adapterEpoch: string): ActivityTimeBinInput | null {
  const clock = observation.clock;
  if (observation.channel !== "acceleration" || observation.signal !== "acceleration" ||
      observation.sourceUnit !== "g" || observation.unit !== "m/s2" || observation.gravityIncluded !== true ||
      observation.qualification !== "conditional-api-profile" || observation.nativeBuildId !== null ||
      clock.semantics !== "acquisition" || clock.unit !== "s" || !finite(clock.value) || clock.value < 0 ||
      clock.mappedSessionMs !== null || clock.mappingErrorMs !== null ||
      ![clock.id, clock.epoch, observation.frameId, adapterEpoch].every(identifier) ||
      !Number.isSafeInteger(sampleIndex) || sampleIndex < 0 ||
      accelerationG.length !== 3 || !accelerationG.every(finite)) return null;
  return {
    source_clock: clock.id, frame_id: observation.frameId, epoch: clock.epoch,
    adapter_epoch: adapterEpoch, clock_kind: "native-source", sample_index: sampleIndex,
    source_time: { kind: "binary64", unit: "s", value: clock.value,
      semantics: "acquisition", qualification: "conditional-api-profile" },
    source_domain_available_time: null,
    acceleration_unit: "g", gravity_included: true, acceleration_g: [...accelerationG],
    source_to_session_mapping: null,
  };
}
