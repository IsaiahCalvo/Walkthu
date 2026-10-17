// SPDX-License-Identifier: MIT
// Authored observation fixtures only. No Basalt/data/model/GT execution.
#include "collector.h"
#include <iostream>
#include <stdexcept>
#include <limits>
using namespace walkthu_retirement;
static int owner;
static uint32_t checks=0;
static void check(bool condition,const char* message){++checks;if(!condition)throw std::runtime_error(message);}
static Binding binding(int maximum=7){return {&owner,1,1,1,1,maximum,std::string(64,'a'),std::string(64,'b'),std::string(64,'c'),std::string(64,'d'),std::string(64,'e'),"authored-processing-v1","authored-clock","clock-one","frame-one"};}
static Values damping(){return Values{}.n(N::Lambda,.1).n(N::Vee,2);}
static Values counts(){return Values{}.i(I::StateCount,3).i(I::PoseCount,1).i(I::LandmarkCount,40).i(I::ObservationCount,90);}
static void send(Collector& c,Phase p,Values v={},int it=-1,int sub=-1,int64_t target=100){c.observe({&owner,1,target,p,it,sub,v});}
static void start(Collector& c,int64_t target=100){send(c,Phase::FrameBegin,{},-1,-1,target);send(c,Phase::ResetBefore,damping(),-1,-1,target);auto v=damping();v.i(I::MaximumIndex,c.binding().configuredMaximumIndex).n(N::InitialLambda,.1).n(N::MinLambda,.01).n(N::MaxLambda,100);send(c,Phase::SolverBegin,v,-1,-1,target);}
static void linearize(Collector& c,int it,int64_t target=100){send(c,Phase::Linearization,Values{}.n(N::BaseCost,10).i(I::LinearizationValid,1),it,-1,target);}
static void solve(Collector& c,int it,int sub=0,bool finite=true,int64_t target=100){send(c,Phase::Factorization,damping().i(I::Rows,30).i(I::Columns,30).i(I::RightHandSideSize,30).i(I::DecompositionInfo,0),it,sub,target);send(c,Phase::Solve,Values{}.i(I::SolveInfo,0).i(I::IncrementSize,30).i(I::IncrementFinite,finite),it,sub,target);}
static Values evaluation(bool accepted=true){return damping().n(N::BaseCost,10).n(N::TrialVisionImuCost,accepted?7:9).n(N::TrialPriorCost,2).n(N::TrialTotalCost,accepted?9:11).n(N::ActualDecrease,accepted?1:-1).n(N::PredictedDecrease,1).n(N::RelativeDecrease,accepted?1:-1).n(N::StepInfinityNorm,.1).i(I::StepValid,1).i(I::StepSuccessful,accepted);}
static void trial(Collector& c,int it,bool accepted=true,bool newLinearization=true,int64_t target=100){if(newLinearization)linearize(c,it,target);solve(c,it,0,true,target);send(c,Phase::TrialEvaluated,evaluation(accepted),it,-1,target);send(c,accepted?Phase::AcceptedUpdated:Phase::RestoreReturned,accepted?damping():damping().i(I::RestoreSnapshotComplete,1).i(I::RestoreSnapshotEqual,1),it,-1,target);}
static void finish(Collector& c,int trials,int rejected,bool converged,bool terminated,const char* reason="",int64_t target=100){auto v=damping();v.i(I::Iterations,trials).i(I::Rejected,rejected).i(I::Converged,converged).i(I::Terminated,terminated).text(reason,std::char_traits<char>::length(reason));send(c,Phase::OptimizerFinish,v,-1,-1,target);}
static void end(Collector& c,int64_t target=100){send(c,Phase::PreMarginalize,counts(),-1,-1,target);send(c,Phase::PostMarginalize,counts(),-1,-1,target);}
int main(){
 {Collector c(binding());send(c,Phase::FrameBegin);end(c);check(c.frame().complete&&c.frame().retainedOrigin==Origin::NoOptimizerAttempt,"no optimizer does not invent accepted state");}
 {Collector c(binding());start(c);trial(c,0);finish(c,1,0,true,true);end(c);check(c.frame().complete&&c.frame().lastAcceptedIteration==0,"actual tolerance finish retained");check(!c.frame().finalRetainedObjective.present&&!c.frame().gradientAvailable&&!c.frame().conditioningAvailable&&!c.frame().fullRankAvailable,"missing evidence stays unavailable");}
 {Collector c(binding(15));start(c);for(int i=0;i<16;i++)trial(c,i);finish(c,16,0,false,false);end(c);check(c.frame().complete&&c.frame().accepted==16&&c.frame().finish.integers[size_t(I::Converged)].value==0,"16 accepted budget exit not converged");}
 {Collector c(binding());start(c);trial(c,0);trial(c,1,false);finish(c,2,1,false,true,"Solver did not converge and reached maximum damping lambda");end(c);check(c.frame().complete&&c.frame().lastAcceptedIteration==0&&c.frame().retainedOrigin==Origin::AcceptedCurrentFrame,"earlier accepted origin retained without masking fatal");check(c.frame().finish.reasonBytes>0&&c.frame().finish.integers[size_t(I::Terminated)].value==1,"fatal outcome retained verbatim");}
 {Collector c(binding());start(c);trial(c,0,false);finish(c,1,1,false,true,"MAX_DAMPING");end(c);check(c.frame().complete&&c.frame().retainedOrigin==Origin::PreoptimizationCurrentFrame&&!c.frame().lastAcceptedTrialObjective.present,"zero accepted restored state not mislabeled accepted");}
 {Collector c(binding());start(c);linearize(c,0);for(int k=0;k<3;k++)solve(c,0,k,false);auto e=evaluation(false);e.n(N::RelativeDecrease,std::numeric_limits<double>::quiet_NaN());send(c,Phase::TrialEvaluated,e,0);send(c,Phase::RestoreReturned,damping().i(I::RestoreSnapshotComplete,1).i(I::RestoreSnapshotEqual,1),0);finish(c,1,1,false,true,"MAX_DAMPING");end(c);check(c.frame().complete&&c.frame().scalarNonfiniteObserved&&c.frame().records[0].subsolves==3,"source finite-retry exhaustion remains visible not healthy");}
 {Collector c(binding());start(c);linearize(c,0);solve(c,0);auto e=evaluation(false);e.n(N::TrialTotalCost,10).n(N::TrialVisionImuCost,8).n(N::ActualDecrease,0).n(N::PredictedDecrease,0).n(N::RelativeDecrease,std::numeric_limits<double>::quiet_NaN()).i(I::StepValid,0);send(c,Phase::TrialEvaluated,e,0);send(c,Phase::RestoreReturned,damping().i(I::RestoreSnapshotComplete,1).i(I::RestoreSnapshotEqual,1),0);finish(c,1,1,false,true,"MAX_DAMPING");end(c);check(c.frame().complete&&c.frame().records[0].evaluation.numbers[size_t(N::ActualDecrease)].value==0,"zero decrease never rewritten to acceptance");}
 {Collector c(binding());start(c);trial(c,0,false);trial(c,1,false,false);finish(c,2,2,false,false);end(c);check(c.frame().complete&&c.frame().records[1].linearizationIteration==0,"rejected backtracking reuses exact linearization phase");}
 {Collector c(binding());start(c);trial(c,0);finish(c,1,0,true,true);send(c,Phase::PreMarginalize,counts());auto later=counts();later.i(I::LandmarkCount,20);send(c,Phase::PostMarginalize,later);check(c.frame().complete&&c.frame().postMarginalize.integers[size_t(I::LandmarkCount)].value==20&&!c.frame().finalRetainedObjective.present,"marginal graph changes not cost-equivalence proof");}
 {Collector c(binding());send(c,Phase::FrameBegin);send(c,Phase::PostMarginalize,counts());check(c.broken(),"missing pre phase fails closed");}
 {Collector c(binding());start(c);trial(c,0);finish(c,1,0,true,true);finish(c,1,0,true,true);check(c.broken(),"duplicate finish rejected");}
 {Collector c(binding());start(c);linearize(c,0);solve(c,0,0,false);solve(c,0,1,false);solve(c,0,2,false);solve(c,0,3,false);check(c.broken()&&c.firstFault()==Fault::SolveOverflow,"fourth subsolve cannot overflow fixed accounting");}
 {Collector c(binding());start(c);linearize(c,8);check(c.broken()&&c.firstFault()==Fault::TrialOverflow,"outside configured budget rejected");}
 {Collector c(binding());send(c,Phase::FrameBegin);c.observe({&owner,2,100,Phase::ResetBefore,-1,-1,damping()});check(c.broken(),"source generation mismatch rejected");}
 {Collector c(binding());send(c,Phase::FrameBegin);int foreign;c.observe({&foreign,1,100,Phase::ResetBefore,-1,-1,damping()});check(c.broken(),"foreign owner rejected");}
 {Collector c(binding());start(c);trial(c,0);finish(c,1,0,true,true);end(c);send(c,Phase::FrameBegin);check(c.broken(),"source target replay rejected");}
 {Collector c(binding());start(c);trial(c,0);finish(c,1,1,true,true);check(c.broken(),"invented rejected count rejected");}
 {Collector c(binding());start(c);linearize(c,0);solve(c,0);send(c,Phase::AcceptedUpdated,damping(),0);check(c.broken(),"outcome without actual trial observation rejected");}
 {Collector c(binding());start(c);linearize(c,0);solve(c,0);send(c,Phase::TrialEvaluated,evaluation(false),0);send(c,Phase::AcceptedUpdated,damping(),0);check(c.broken(),"accepted phase cannot hide rejected branch");}
 {Collector c(binding());send(c,Phase::FrameBegin);c.retire();end(c);check(c.broken(),"retired owner cannot complete new evidence");}
 {Collector c(binding());send(c,Phase::FrameBegin);auto v=damping();v.reasonPresent=true;v.reasonBytes=513;send(c,Phase::ResetBefore,v);check(c.broken()&&c.firstFault()==Fault::ReasonOverflow,"reason overflow explicit");}
 {auto b=binding();b.configSha256="";Collector c(b);check(c.broken(),"missing independent model binding unavailable");}
 {Collector c(binding());start(c);trial(c,0);finish(c,1,0,true,true);end(c);const auto prefix=c.frame();start(c,200);trial(c,0,false,true,200);finish(c,1,1,false,true,"MAX_DAMPING",200);end(c,200);check(prefix.complete&&prefix.lastAcceptedIteration==0&&prefix.targetNs==100&&c.frame().targetNs==200,"future fatal frame cannot rewrite owned prefix snapshot");}
 {Collector c(binding());start(c);trial(c,0);linearize(c,1);linearize(c,1);check(c.broken(),"duplicate linearization rejected");}
 {Collector c(binding());start(c);trial(c,0);solve(c,1);check(c.broken(),"accepted update requires fresh actual linearization before another solve");}
 {Collector c(binding());start(c);linearize(c,0);solve(c,0);send(c,Phase::TrialEvaluated,evaluation(false),0);send(c,Phase::RestoreReturned,damping().i(I::RestoreSnapshotComplete,1).i(I::RestoreSnapshotEqual,0),0);finish(c,1,1,false,true,"MAX_DAMPING");end(c);check(c.frame().complete&&!c.frame().allReturnedRestoresPublicEqual&&c.frame().retainedOrigin==Origin::Unavailable,"unequal returned public restore does not prove retained origin");}
 {Collector c(binding());start(c);trial(c,0);linearize(c,1);solve(c,1);send(c,Phase::TrialEvaluated,evaluation(false),1);send(c,Phase::RestoreReturned,damping().i(I::RestoreSnapshotComplete,0).i(I::RestoreSnapshotEqual,1),1);finish(c,2,1,false,true,"MAX_DAMPING");end(c);check(c.frame().complete&&c.frame().lastAcceptedIteration==0&&c.frame().retainedOrigin==Origin::Unavailable,"incomplete public snapshot does not turn last accepted branch into state proof");}
 std::cout<<checks<<" authored retirement-witness checks passed\n";
}
