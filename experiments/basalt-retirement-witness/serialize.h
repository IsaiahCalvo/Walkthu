// SPDX-License-Identifier: MIT
#pragma once
#include "collector.h"
#include <nlohmann/json.hpp>
namespace walkthu_retirement {
using Json=nlohmann::json;
inline Json numberJson(const Number& n) {
  return {{"available",n.present},{"finite",n.present?Json(n.finite):Json(nullptr)},
    {"value",n.present&&n.finite?Json(n.value):Json(nullptr)},
    {"nonfinite",!n.present||n.finite?Json(nullptr):Json(std::isnan(n.value)?"nan":n.value>0?"positive-infinity":"negative-infinity")}};
}
inline Json valuesJson(const Values& v) {
  static const char* numbers[]={"lambda","lambda_vee","configured_initial_lambda","configured_min_lambda","configured_max_lambda",
    "base_linearization_cost","trial_vision_imu_bias_cost","trial_prior_cost","trial_total_cost","actual_decrease",
    "predicted_decrease","relative_decrease","mixed_state_step_infinity_norm"};
  static const char* integers[]={"configured_maximum_index","reduced_rows","reduced_columns","rhs_size","increment_size",
    "ldlt_decomposition_info","ldlt_solve_info","increment_finite","linearization_numerically_valid","step_valid","step_successful",
    "iterations","rejected_iterations","converged","terminated","state_count","pose_count","landmark_count","observation_count",
    "restore_public_snapshot_complete","restore_public_snapshot_equal"};
  static_assert(sizeof(numbers)/sizeof(*numbers)==size_t(N::Count),"number names exhaustive");
  static_assert(sizeof(integers)/sizeof(*integers)==size_t(I::Count),"integer names exhaustive");
  Json result=Json::object();
  for(size_t k=0;k<size_t(N::Count);++k)result[numbers[k]]=numberJson(v.numbers[k]);
  for(size_t k=0;k<size_t(I::Count);++k)result[integers[k]]=v.integers[k].present?Json(v.integers[k].value):Json(nullptr);
  result["source_reason"]=v.reasonPresent&&!v.reasonTruncated&&v.reasonBytes<=v.reason.size()?Json(std::string(v.reason.data(),v.reasonBytes)):Json(nullptr);
  result["reason_truncated"]=v.reasonTruncated;return result;
}
inline Json serialize(const Binding& b,const Frame& f,const Ledger& ledger,bool broken,Fault fault=Fault::None) {
  Json trials=Json::array(),linearizations=Json::array();
  for(size_t k=0;k<16;++k){
    if(f.linearizationPresent[k])linearizations.push_back({{"iteration",k},{"values",valuesJson(f.linearizations[k])}});
    const auto& t=f.records[k];if(!t.subsolves&&!t.evaluated)continue;
    Json solves=Json::array();for(size_t j=0;j<t.subsolves;++j)solves.push_back({{"subsolve",j},
      {"factorization",valuesJson(t.factors[j])},{"solve",valuesJson(t.solves[j])}});
    trials.push_back({{"iteration",k},{"linearization_iteration",t.linearizationIteration},{"regularized_solves",solves},
      {"trial_evaluated",t.evaluated},{"evaluation",valuesJson(t.evaluation)},
      {"outcome_seen",t.outcomeSeen},{"outcome",t.outcomeSeen?Json(t.accepted?"accepted-updated":"restore-returned"):Json(nullptr)},
      {"updated_damping_and_restore",valuesJson(t.outcome)}});
  }
  const auto admittedOrigin=f.complete&&!broken?f.retainedOrigin:Origin::Unavailable;
  const char* origin=admittedOrigin==Origin::NoOptimizerAttempt?"no-optimizer-attempt":
    admittedOrigin==Origin::AcceptedCurrentFrame?"accepted-current-frame":
    admittedOrigin==Origin::PreoptimizationCurrentFrame?"preoptimization-current-frame":"unavailable";
  return {{"protocol","walkthu-solver-retirement-witness/v1"},{"complete",f.complete&&!broken},
    {"first_fault_code",int(fault)},{"phase",f.ended?"post-marginalize":"partial"},{"source_generation",std::to_string(b.sourceGeneration)},
    {"handle",std::to_string(b.handle)},{"observer_epoch",std::to_string(b.observerEpoch)},{"diagnostic_epoch",std::to_string(b.diagnosticEpoch)},
    {"module_sha256",b.moduleSha256},{"independent_creation_receipt_sha256",b.creationReceiptSha256},
    {"calibration_sha256",b.calibrationSha256},{"config_sha256",b.configSha256},{"processing_sha256",b.processingSha256},{"image_processing_identity",b.processingIdentity},
    {"source_clock",b.sourceClock},{"clock_epoch",b.clockEpoch},{"frame_epoch",b.frameEpoch},
    {"target_ns",f.targetNs>=0?Json(std::to_string(f.targetNs)):Json(nullptr)},
    {"frame_sequence",std::to_string(f.sequence)},{"observed_events",f.eventCount},{"drain_confirmed",f.drained},
    {"drain_semantics","ownership-transferred-to-caller-not-durable-write-attestation"},
    {"chronological_drain_complete",f.sequence>0&&!broken&&ledger.framesCompleted==ledger.framesDrained&&(!f.sequence||f.drained)},
    {"lifetime",Json{{"callbacks_observed",std::to_string(ledger.callbacksObserved)},
      {"frames_started",std::to_string(ledger.framesStarted)},{"frames_completed",std::to_string(ledger.framesCompleted)},
      {"frames_drained",std::to_string(ledger.framesDrained)},{"last_drained_sequence",std::to_string(ledger.lastDrainedSequence)},
      {"linearizations",std::to_string(ledger.linearizations)},{"regularized_subsolves",std::to_string(ledger.regularizedSubsolves)},
      {"trial_outcomes",std::to_string(ledger.trialOutcomes)},{"accepted_trials",std::to_string(ledger.acceptedTrials)},
      {"restored_trials",std::to_string(ledger.restoredTrials)},{"source_converged_frames",std::to_string(ledger.sourceConvergedFrames)},
      {"source_terminated_unconverged_frames",std::to_string(ledger.sourceTerminatedUnconvergedFrames)},
      {"source_unterminated_frames",std::to_string(ledger.sourceUnterminatedFrames)},{"fault_observations",std::to_string(ledger.faultObservations)},
      {"missed_drain_attempts",std::to_string(ledger.missedDrainAttempts)},{"counter_overflow",ledger.counterOverflow},{"retired",ledger.retired}}},
    {"optimizer_attempted",f.attempted},{"reset_before",valuesJson(f.resetBefore)},
    {"solver_begin",valuesJson(f.solverBegin)},{"linearizations",linearizations},{"trials",trials},
    {"finish",f.finishSeen?valuesJson(f.finish):Json(nullptr)},
    {"pre_marginalize_graph_counts",f.preMarginalizeSeen?valuesJson(f.preMarginalize):Json(nullptr)},
    {"post_marginalize_graph_counts",f.ended?valuesJson(f.postMarginalize):Json(nullptr)},
    {"graph_identity",nullptr},{"marginal_prior_identity",nullptr},{"retained_origin",origin},
    {"retained_origin_scope","source-branch-history-and-selected-public-restore-fields-not-full-state"},
    {"returned_restore_public_identity",f.restored?Json(f.allReturnedRestoresPublicEqual):Json(nullptr)},
    {"retained_origin_unavailable_reason",f.preMarginalizeSeen&&!f.allReturnedRestoresPublicEqual?Json("returned-public-restore-unverified"):Json(nullptr)},
    {"last_accepted_iteration",f.lastAcceptedIteration>=0?Json(f.lastAcceptedIteration):Json(nullptr)},
    {"last_accepted_trial_objective",numberJson(f.lastAcceptedTrialObjective)},
    {"final_retained_objective",numberJson(f.finalRetainedObjective)},
    {"final_retained_objective_unavailable_reason","no-observational-reevaluation-implemented"},
    {"scalar_nonfinite_observed",f.scalarNonfiniteObserved},
    {"undamped_rank",nullptr},{"conditioning",nullptr},{"gradient",nullptr},
    {"full_frame_rollback",false},{"physical_accuracy",nullptr},{"same_world_recovery",nullptr},
    {"provider_recovery_authorized",false},{"eligibility_decision",nullptr}};
}
inline Json serialize(const Collector& c) {return serialize(c.binding(),c.frame(),c.ledger(),c.broken(),c.firstFault());}
} // namespace walkthu_retirement
