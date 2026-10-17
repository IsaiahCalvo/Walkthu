// SPDX-License-Identifier: MIT
#pragma once
#include "bridge.h"
#include "serialize.h"
#include <ostream>
namespace walkthu_retirement {
inline bool sameBinding(const Binding& a,const Binding& b) {
  return a.owner==b.owner&&a.sourceGeneration==b.sourceGeneration&&a.handle==b.handle&&
    a.observerEpoch==b.observerEpoch&&a.diagnosticEpoch==b.diagnosticEpoch&&
    a.configuredMaximumIndex==b.configuredMaximumIndex&&a.moduleSha256==b.moduleSha256&&
    a.creationReceiptSha256==b.creationReceiptSha256&&a.calibrationSha256==b.calibrationSha256&&
    a.configSha256==b.configSha256&&a.processingSha256==b.processingSha256&&a.processingIdentity==b.processingIdentity&&
    a.sourceClock==b.sourceClock&&a.clockEpoch==b.clockEpoch&&a.frameEpoch==b.frameEpoch;
}
// Harness must call record(actualEmittedTarget) after EVERY real emission and
// require true before invoking the kernel for another frame. Stream ownership,
// fresh path/hash/receipt and actual kernel disposal remain outer responsibilities.
class ChronologicalJournal {
  const Binding binding_; std::ostream& output_; const uint64_t cap_;
  uint64_t nextSequence_=1,bytes_=0,records_=0;bool failed_=false;
  bool fail() noexcept {failed_=true;faultActualWitness(binding_.owner,binding_.sourceGeneration,Fault::JournalFailure);return false;}
 public:
  ChronologicalJournal(const Binding& binding,std::ostream& output,uint64_t byteCap)
    :binding_(binding),output_(output),cap_(byteCap),failed_(!valid(binding)||!byteCap){}
  bool record(int64_t actualEmittedTarget) noexcept {
    if(failed_)return false;
    try {
      Binding observed;Frame frame;Ledger ledger;bool broken=false;Fault fault=Fault::None;
      if(!drainCompletedWitness(binding_.owner,binding_.sourceGeneration,nextSequence_,observed,frame,ledger,broken,fault)||
         broken||!sameBinding(binding_,observed)||frame.targetNs!=actualEmittedTarget||!frame.drained||
         ledger.framesDrained!=nextSequence_||ledger.lastDrainedSequence!=nextSequence_)return fail();
      const std::string row=serialize(observed,frame,ledger,broken,fault).dump()+"\n";
      if(bytes_>cap_||row.size()>cap_-bytes_)return fail();
      output_.write(row.data(),std::streamsize(row.size()));output_.flush();
      if(!output_)return fail();
      bytes_+=row.size();++records_;++nextSequence_;return true;
    }catch(...){return fail();}
  }
  bool failed() const noexcept {return failed_;}
  uint64_t recordsWritten() const noexcept {return records_;}
  uint64_t bytesWritten() const noexcept {return bytes_;}
};
} // namespace walkthu_retirement
