// SPDX-License-Identifier: MIT
#include "journal.h"
#include <sstream>
#include <iostream>
#include <stdexcept>
using namespace walkthu_retirement;
static uint32_t checks=0;static void need(bool ok){++checks;if(!ok)throw std::runtime_error("authored journal control");}
static void frame(const void* owner,int64_t target){Observation o{owner,1,target,Phase::FrameBegin,-1,-1,{}};walkthu_basalt_retirement_witness_v1(&o);o.values.i(I::StateCount,1).i(I::PoseCount,0).i(I::LandmarkCount,0).i(I::ObservationCount,0);o.phase=Phase::PreMarginalize;walkthu_basalt_retirement_witness_v1(&o);o.phase=Phase::PostMarginalize;walkthu_basalt_retirement_witness_v1(&o);}
struct FailBuffer:std::streambuf{std::streamsize xsputn(const char*,std::streamsize)override{return 0;}int_type overflow(int_type)override{return traits_type::eof();}};
int main(int argc,char** argv){
 int owner;Binding b{&owner,1,1,1,1,7,std::string(64,'a'),std::string(64,'b'),std::string(64,'c'),std::string(64,'d'),std::string(64,'e'),"authored-processing-v1","authored-clock","clock-one","frame-one"};need(bindActualWitness(b));
 std::ostringstream good;FailBuffer badBuffer;std::ostream bad(&badBuffer);
 const bool writeFailure=argc==2&&std::string(argv[1])=="write-failure",budget=argc==2&&std::string(argv[1])=="budget";
 ChronologicalJournal journal(b,writeFailure?bad:good,budget?8:1024*1024);frame(&owner,100);
 if(writeFailure||budget){need(!journal.record(100)&&journal.failed()&&journal.recordsWritten()==0);Binding observed;Frame last;Ledger ledger;bool broken;Fault fault;need(copyCurrentWitness(&owner,1,observed,last,ledger,broken,fault)&&broken&&fault==Fault::JournalFailure&&ledger.framesDrained==1);need(!journal.record(100));}
 else{need(argc==1);need(journal.record(100));const auto prefix=good.str();frame(&owner,200);need(journal.record(200)&&journal.recordsWritten()==2&&good.str().substr(0,prefix.size())==prefix);need(retireActualWitness(&owner,1));Binding observed;Frame last;Ledger ledger;bool broken;Fault fault;need(copyCurrentWitness(&owner,1,observed,last,ledger,broken,fault)&&!broken&&ledger.retired&&ledger.framesCompleted==2&&ledger.framesDrained==2);}
 std::cout<<checks<<" authored journal checks passed\n";
}
