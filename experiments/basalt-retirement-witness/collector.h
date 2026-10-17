// SPDX-License-Identifier: MIT
#pragma once
#include "witness_abi.h"
#include <limits>
#include <string>
namespace walkthu_retirement {
struct Binding {
  const void* owner=nullptr; uint64_t sourceGeneration=0,handle=0,observerEpoch=0,diagnosticEpoch=0;
  int32_t configuredMaximumIndex=-1;
  std::string moduleSha256, creationReceiptSha256, calibrationSha256,
    configSha256, processingSha256, processingIdentity, sourceClock, clockEpoch, frameEpoch;
};
inline bool digest(const std::string& value) {
  if(value.size()!=64) return false;
  for(char c:value) if(!((c>='0'&&c<='9')||(c>='a'&&c<='f'))) return false;
  return value!=std::string(64,'0');
}
inline bool valid(const Binding& b) {
  return b.owner && b.sourceGeneration && b.handle && b.observerEpoch && b.diagnosticEpoch && (b.configuredMaximumIndex==7||b.configuredMaximumIndex==15) &&
    digest(b.moduleSha256)&&digest(b.creationReceiptSha256)&&digest(b.calibrationSha256)&&
    digest(b.configSha256)&&digest(b.processingSha256)&&!b.processingIdentity.empty()&&b.processingIdentity.size()<=256&&!b.sourceClock.empty()&&b.sourceClock.size()<=256&&
    !b.clockEpoch.empty()&&b.clockEpoch.size()<=256&&!b.frameEpoch.empty()&&b.frameEpoch.size()<=256;
}
enum class Fault : uint8_t { None, Integrity, BindingOrLifetime, EventOverflow, SolveOverflow, TrialOverflow, ReasonOverflow, SequenceOverflow, UndrainedFrame, DrainMismatch, LedgerOverflow, RetiredUndrained, JournalFailure };
enum class Origin : uint8_t { Unavailable, NoOptimizerAttempt,
  PreoptimizationCurrentFrame, AcceptedCurrentFrame };
// Fixed upper bounds: 16 trials, 3 regularized solves each, and at most 180 events/frame.
// No historical queue and no raw matrix/state/image storage.
struct Trial {
  bool evaluated=false, outcomeSeen=false, accepted=false;
  int32_t linearizationIteration=-1;
  uint32_t subsolves=0;
  std::array<Values,3> factors{}, solves{};
  Values evaluation{}, outcome{};
};
struct Ledger {
  uint64_t callbacksObserved=0,framesStarted=0,framesCompleted=0,framesDrained=0,
    linearizations=0,regularizedSubsolves=0,trialOutcomes=0,acceptedTrials=0,restoredTrials=0,
    sourceConvergedFrames=0,sourceTerminatedUnconvergedFrames=0,sourceUnterminatedFrames=0,
    faultObservations=0,missedDrainAttempts=0,lastDrainedSequence=0;
  bool counterOverflow=false,retired=false;
};
struct Frame {
  int64_t targetNs=-1; uint64_t sequence=0, eventCount=0;
  bool ended=false, complete=false, drained=false, attempted=false, finishSeen=false,
    preMarginalizeSeen=false, resetBeforeSeen=false, scalarNonfiniteObserved=false,
    allReturnedRestoresPublicEqual=true;
  uint32_t trials=0, accepted=0, restored=0;
  int32_t currentLinearization=-1,lastAcceptedIteration=-1;
  bool factorPending=false;
  Values resetBefore{},solverBegin{},finish{},preMarginalize{},postMarginalize{};
  std::array<Values,16> linearizations{};
  std::array<bool,16> linearizationPresent{};
  std::array<Trial,16> records{};
  Origin retainedOrigin=Origin::Unavailable;
  Number lastAcceptedTrialObjective{}, finalRetainedObjective{};
  // Deliberately unavailable: no new reevaluation or rank/gradient computation.
  bool gradientAvailable=false, conditioningAvailable=false, fullRankAvailable=false;
};
class Collector {
  Binding binding_; Frame frame_; Ledger ledger_; bool broken_=false,retired_=false; Fault fault_=Fault::None;
  int64_t lastTarget_=-1; uint64_t nextSequence_=1;
  const Integer& field(const Values& v,I f) const {return v.integers[size_t(f)];}
  bool equals(const Values& v,I f,int64_t x) const {const auto& q=field(v,f);return q.present&&q.value==x;}
  bool boolean(const Values& v,I f) const {const auto& q=field(v,f);return q.present&&(q.value==0||q.value==1);}
  bool number(const Values& v,N f) const {return v.numbers[size_t(f)].present;}
  bool trialNumbers(const Values& v) const {
    for(auto f:{N::BaseCost,N::TrialVisionImuCost,N::TrialPriorCost,N::TrialTotalCost,
                N::ActualDecrease,N::PredictedDecrease,N::RelativeDecrease,N::StepInfinityNorm,N::Lambda,N::Vee})
      if(!number(v,f)) return false;
    return true;
  }
  void fail(Fault fault=Fault::Integrity) noexcept {
    if(fault_==Fault::None)fault_=fault;
    if(ledger_.faultObservations!=std::numeric_limits<uint64_t>::max())++ledger_.faultObservations;
    else ledger_.counterOverflow=true;
    broken_=true;frame_.complete=false;
  }
  bool count(uint64_t& counter) noexcept {
    if(counter==std::numeric_limits<uint64_t>::max()){ledger_.counterOverflow=true;fail(Fault::LedgerOverflow);return false;}
    ++counter;return true;
  }
 public:
  explicit Collector(const Binding& binding):binding_(binding),broken_(!valid(binding)),fault_(broken_?Fault::BindingOrLifetime:Fault::None) {}
  const Binding& binding() const noexcept {return binding_;}
  const Frame& frame() const noexcept {return frame_;}
  const Ledger& ledger() const noexcept {return ledger_;}
  bool broken() const noexcept {return broken_;}
  Fault firstFault() const noexcept {return fault_;}
  void fault(Fault fault=Fault::Integrity) noexcept {fail(fault);}
  bool retire() noexcept {
    if(retired_)return false;
    if(frame_.sequence&&!frame_.drained)fail(Fault::RetiredUndrained);
    retired_=true;ledger_.retired=true;return true;
  }
  bool drainCompleted(uint64_t expectedSequence,Frame& destination) noexcept {
    destination=Frame{};
    if(broken_||retired_||!frame_.complete||!frame_.ended||frame_.drained||
       expectedSequence!=frame_.sequence||ledger_.lastDrainedSequence+1!=expectedSequence){fail(Fault::DrainMismatch);return false;}
    if(!count(ledger_.framesDrained))return false;
    ledger_.lastDrainedSequence=expectedSequence;frame_.drained=true;
    destination=frame_;return true;
  }
  void observe(const Observation& o) noexcept {
    if(!count(ledger_.callbacksObserved))return;
    if(broken_||retired_||o.owner!=binding_.owner||o.sourceGeneration!=binding_.sourceGeneration||o.targetNs<0){fail(Fault::BindingOrLifetime);return;}
    const Values& v=o.values;
    for(const auto& n:v.numbers) if((!n.present&&n.finite)||(n.present&&n.finite!=bool(std::isfinite(n.value)))){fail();return;}
    if(v.reasonTruncated||v.reasonBytes>v.reason.size()){fail(Fault::ReasonOverflow);return;}
    if(o.phase==Phase::FrameBegin) {
      if(nextSequence_==std::numeric_limits<uint64_t>::max()){fail(Fault::SequenceOverflow);return;}
      if(frame_.sequence&&frame_.ended&&!frame_.drained){
        count(ledger_.missedDrainAttempts);fail(Fault::UndrainedFrame);return;
      }
      if((frame_.sequence&&!frame_.ended)||o.targetNs<=lastTarget_||nextSequence_==std::numeric_limits<uint64_t>::max()||o.iteration!=-1||o.subsolve!=-1){fail();return;}
      if(!count(ledger_.framesStarted))return;
      frame_=Frame{};frame_.sequence=nextSequence_++;frame_.targetNs=o.targetNs;
      frame_.eventCount=1;return;
    }
    if(!frame_.sequence||frame_.ended||o.targetNs!=frame_.targetNs){fail();return;}
    if(++frame_.eventCount>180){fail(Fault::EventOverflow);return;}
    for(const auto& n:v.numbers) if(n.present&&!n.finite) frame_.scalarNonfiniteObserved=true;
    if(o.phase!=Phase::Factorization&&o.phase!=Phase::Solve&&o.subsolve!=-1){fail();return;}
    if((o.phase==Phase::ResetBefore||o.phase==Phase::SolverBegin||o.phase==Phase::OptimizerFinish||o.phase==Phase::PreMarginalize||o.phase==Phase::PostMarginalize)&&o.iteration!=-1){fail();return;}
    if(o.phase==Phase::ResetBefore) {
      if(frame_.resetBeforeSeen||frame_.attempted||frame_.preMarginalizeSeen||!number(v,N::Lambda)||!number(v,N::Vee)){fail();return;}
      frame_.resetBeforeSeen=true;frame_.resetBefore=v;return;
    }
    if(o.phase==Phase::SolverBegin) {
      if(!frame_.resetBeforeSeen||frame_.attempted||!equals(v,I::MaximumIndex,binding_.configuredMaximumIndex)){fail();return;}
      for(auto f:{N::Lambda,N::Vee,N::InitialLambda,N::MinLambda,N::MaxLambda}) if(!number(v,f)){fail();return;}
      frame_.attempted=true;frame_.solverBegin=v;return;
    }
    if(o.phase==Phase::OptimizerFinish) {
      if(!frame_.attempted||!frame_.trials||frame_.finishSeen||frame_.factorPending||
         !equals(v,I::Iterations,frame_.trials)||!equals(v,I::Rejected,frame_.restored)||
         !boolean(v,I::Converged)||!boolean(v,I::Terminated)||!v.reasonPresent||!number(v,N::Lambda)||!number(v,N::Vee)){fail();return;}
      for(uint32_t k=0;k<frame_.trials;k++) if(!frame_.records[k].outcomeSeen){fail();return;}
      if(equals(v,I::Converged,1)){if(!count(ledger_.sourceConvergedFrames))return;}
      else if(equals(v,I::Terminated,1)){if(!count(ledger_.sourceTerminatedUnconvergedFrames))return;}
      else if(!count(ledger_.sourceUnterminatedFrames))return;
      frame_.finishSeen=true;frame_.finish=v;return;
    }
    if(o.phase==Phase::PreMarginalize) {
      if(frame_.preMarginalizeSeen||(frame_.attempted&&!frame_.finishSeen)||(!frame_.attempted&&frame_.resetBeforeSeen)){fail();return;}
      for(auto f:{I::StateCount,I::PoseCount,I::LandmarkCount,I::ObservationCount})if(!field(v,f).present||field(v,f).value<0){fail();return;}
      frame_.preMarginalizeSeen=true;frame_.preMarginalize=v;
      frame_.retainedOrigin=!frame_.attempted?Origin::NoOptimizerAttempt:
        !frame_.allReturnedRestoresPublicEqual?Origin::Unavailable:
        frame_.accepted?Origin::AcceptedCurrentFrame:Origin::PreoptimizationCurrentFrame;
      return;
    }
    if(o.phase==Phase::PostMarginalize) {
      if(!frame_.preMarginalizeSeen){fail();return;}
      for(auto f:{I::StateCount,I::PoseCount,I::LandmarkCount,I::ObservationCount})if(!field(v,f).present||field(v,f).value<0){fail();return;}
      if(!count(ledger_.framesCompleted))return;
      frame_.postMarginalize=v;frame_.ended=true;frame_.complete=!broken_;lastTarget_=o.targetNs;return;
    }
    if(o.iteration>binding_.configuredMaximumIndex){fail(Fault::TrialOverflow);return;}
    if(!frame_.attempted||frame_.finishSeen||o.iteration<0||o.subsolve < -1){fail();return;}
    if(o.phase==Phase::Linearization) {
      if(uint32_t(o.iteration)!=frame_.trials||frame_.factorPending||frame_.linearizationPresent[size_t(o.iteration)]||
         (frame_.trials&&!frame_.records[frame_.trials-1].accepted)||!boolean(v,I::LinearizationValid)||!number(v,N::BaseCost)){fail();return;}
      if(!count(ledger_.linearizations))return;
      frame_.currentLinearization=o.iteration;frame_.linearizationPresent[size_t(o.iteration)]=true;
      frame_.linearizations[size_t(o.iteration)]=v;return;
    }
    if(uint32_t(o.iteration)!=frame_.trials||frame_.currentLinearization<0){fail();return;}
    Trial& t=frame_.records[size_t(o.iteration)];t.linearizationIteration=frame_.currentLinearization;
    if(o.phase==Phase::Factorization) {
      if(t.subsolves>=3){fail(Fault::SolveOverflow);return;}
      if(t.evaluated||frame_.factorPending||t.subsolves>=3||o.subsolve!=int32_t(t.subsolves)||
         (frame_.trials&&frame_.records[frame_.trials-1].accepted&&frame_.currentLinearization!=o.iteration)||
         (t.subsolves&&equals(t.solves[t.subsolves-1],I::IncrementFinite,1))||
         !field(v,I::DecompositionInfo).present||!field(v,I::Rows).present||!field(v,I::Columns).present||
         !field(v,I::RightHandSideSize).present||!number(v,N::Lambda)||!number(v,N::Vee)){fail();return;}
      t.factors[t.subsolves]=v;frame_.factorPending=true;return;
    }
    if(o.phase==Phase::Solve) {
      if(!frame_.factorPending||t.subsolves>=3||o.subsolve!=int32_t(t.subsolves)||!boolean(v,I::IncrementFinite)||!field(v,I::SolveInfo).present||!field(v,I::IncrementSize).present){fail();return;}
      if(!count(ledger_.regularizedSubsolves))return;
      t.solves[t.subsolves++]=v;frame_.factorPending=false;return;
    }
    if(o.phase==Phase::TrialEvaluated) {
      if(t.evaluated||frame_.factorPending||!t.subsolves||
         (!equals(t.solves[t.subsolves-1],I::IncrementFinite,1)&&t.subsolves!=3)||
         !trialNumbers(v)||!boolean(v,I::StepValid)||!boolean(v,I::StepSuccessful)){fail();return;}
      t.evaluated=true;t.evaluation=v;return;
    }
    if(o.phase==Phase::AcceptedUpdated||o.phase==Phase::RestoreReturned) {
      const bool accepted=o.phase==Phase::AcceptedUpdated;
      if(!t.evaluated||t.outcomeSeen||!equals(t.evaluation,I::StepSuccessful,accepted?1:0)||!number(v,N::Lambda)||!number(v,N::Vee)){fail();return;}
      if(!accepted&&(!boolean(v,I::RestoreSnapshotComplete)||!boolean(v,I::RestoreSnapshotEqual))){fail();return;}
      if(!count(ledger_.trialOutcomes))return;
      if(accepted){if(!count(ledger_.acceptedTrials))return;}else if(!count(ledger_.restoredTrials))return;
      t.outcomeSeen=true;t.accepted=accepted;t.outcome=v;
      if(accepted){++frame_.accepted;frame_.lastAcceptedIteration=o.iteration;frame_.lastAcceptedTrialObjective=t.evaluation.numbers[size_t(N::TrialTotalCost)];}
      else {++frame_.restored;frame_.allReturnedRestoresPublicEqual=frame_.allReturnedRestoresPublicEqual&&
        equals(v,I::RestoreSnapshotComplete,1)&&equals(v,I::RestoreSnapshotEqual,1);}
      ++frame_.trials;return;
    }
    fail();
  }
};
} // namespace walkthu_retirement
