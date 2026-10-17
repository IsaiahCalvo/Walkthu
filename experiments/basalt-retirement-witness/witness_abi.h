// SPDX-License-Identifier: MIT
#pragma once
#include <array>
#include <cmath>
#include <cstddef>
#include <cstdint>
namespace walkthu_retirement {
enum class Phase : uint8_t { FrameBegin, ResetBefore, SolverBegin, Linearization,
  Factorization, Solve, TrialEvaluated, AcceptedUpdated, RestoreReturned,
  OptimizerFinish, PreMarginalize, PostMarginalize };
enum class N : uint8_t { Lambda, Vee, InitialLambda, MinLambda, MaxLambda,
  BaseCost, TrialVisionImuCost, TrialPriorCost, TrialTotalCost, ActualDecrease,
  PredictedDecrease, RelativeDecrease, StepInfinityNorm, Count };
enum class I : uint8_t { MaximumIndex, Rows, Columns, RightHandSideSize,
  IncrementSize, DecompositionInfo, SolveInfo, IncrementFinite,
  LinearizationValid, StepValid, StepSuccessful, Iterations, Rejected,
  Converged, Terminated, StateCount, PoseCount, LandmarkCount, ObservationCount, RestoreSnapshotComplete, RestoreSnapshotEqual, Count };
struct Number { bool present=false, finite=false; double value=0; };
struct Integer { bool present=false; int64_t value=0; };
struct Values {
  std::array<Number, size_t(N::Count)> numbers{};
  std::array<Integer, size_t(I::Count)> integers{};
  bool reasonPresent=false, reasonTruncated=false;
  size_t reasonBytes=0;
  std::array<char, 512> reason{};
  Values& n(N field, double value) noexcept {
    numbers[size_t(field)]={true,std::isfinite(value),value}; return *this;
  }
  Values& i(I field, int64_t value) noexcept {
    integers[size_t(field)]={true,value}; return *this;
  }
  Values& text(const char* data, size_t bytes) noexcept {
    reasonPresent=true; reasonBytes=bytes;
    reasonTruncated=bytes>reason.size() || (bytes && !data);
    if(data) for(size_t k=0;k<bytes && k<reason.size();++k) reason[k]=data[k];
    return *this;
  }
};
struct Observation {
  const void* owner=nullptr; uint64_t sourceGeneration=0; int64_t targetNs=-1;
  Phase phase=Phase::FrameBegin; int32_t iteration=-1, subsolve=-1;
  Values values;
};
} // namespace walkthu_retirement
extern "C" void walkthu_basalt_retirement_witness_v1(
  const walkthu_retirement::Observation*) noexcept __attribute__((weak));
namespace walkthu_retirement {
inline void emit(const void* owner,uint64_t generation,int64_t target,Phase phase,
                 int32_t iteration,int32_t subsolve,const Values& values) noexcept {
  if(walkthu_basalt_retirement_witness_v1) {
    const Observation observation{owner,generation,target,phase,iteration,subsolve,values};
    walkthu_basalt_retirement_witness_v1(&observation);
  }
}
} // namespace walkthu_retirement
