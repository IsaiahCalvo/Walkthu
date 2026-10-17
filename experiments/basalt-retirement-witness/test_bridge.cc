// SPDX-License-Identifier: MIT
#include "bridge.h"
#include <iostream>
#include <stdexcept>
using namespace walkthu_retirement;
static uint32_t checks=0;
static void need(bool ok){++checks;if(!ok)throw std::runtime_error("authored bridge control");}
static Binding binding(const void* owner,uint64_t generation){return {owner,generation,1,1,1,7,std::string(64,'a'),std::string(64,'b'),std::string(64,'c'),std::string(64,'d'),std::string(64,'e'),"authored-processing-v1","authored-clock","clock-one","frame-one"};}
static Values counts(){return Values{}.i(I::StateCount,3).i(I::PoseCount,1).i(I::LandmarkCount,40).i(I::ObservationCount,90);}
int main(int argc,char** argv){
 int oldOwner,newOwner;auto old=binding(&oldOwner,1),current=binding(&newOwner,2);
 Observation event{&oldOwner,1,100,Phase::FrameBegin,-1,-1,{}};
 if(argc==2&&std::string(argv[1])=="late-bind"){
   walkthu_basalt_retirement_witness_v1(&event);need(unboundCallbackCount()==1);need(!bindActualWitness(old));
 }else if(argc==2&&std::string(argv[1])=="prebind-null"){
   walkthu_basalt_retirement_witness_v1(nullptr);need(unboundCallbackCount()==1);need(!bindActualWitness(old));
 }else{
   need(argc==1);need(bindActualWitness(old));need(!bindActualWitness(current));
   walkthu_basalt_retirement_witness_v1(&event);event.phase=Phase::PreMarginalize;event.values=counts();walkthu_basalt_retirement_witness_v1(&event);event.phase=Phase::PostMarginalize;walkthu_basalt_retirement_witness_v1(&event);
   Binding snapshotBinding;Frame snapshot;Ledger ledger;bool broken;Fault fault;
   need(copyCurrentWitness(&oldOwner,1,snapshotBinding,snapshot,ledger,broken,fault)&&!broken&&snapshot.complete&&!snapshot.drained);
   need(!drainCompletedWitness(&newOwner,2,1,snapshotBinding,snapshot,ledger,broken,fault));
   need(drainCompletedWitness(&oldOwner,1,1,snapshotBinding,snapshot,ledger,broken,fault)&&!broken&&snapshot.drained&&ledger.framesDrained==1);
   need(!retireActualWitness(&newOwner,2));need(retireActualWitness(&oldOwner,1));
   need(copyCurrentWitness(&oldOwner,1,snapshotBinding,snapshot,ledger,broken,fault)&&!broken&&ledger.retired&&ledger.framesDrained==1);
   need(!retireActualWitness(&oldOwner,1));need(!bindActualWitness(old));need(!bindActualWitness(current));
   event.owner=&newOwner;event.sourceGeneration=2;walkthu_basalt_retirement_witness_v1(&event);
   need(copyCurrentWitness(&oldOwner,1,snapshotBinding,snapshot,ledger,broken,fault)&&broken&&ledger.retired&&ledger.callbacksObserved==4&&ledger.framesDrained==1);
 }
 std::cout<<checks<<" authored bridge checks passed\n";
}
