// SPDX-License-Identifier: MIT
// Append only to a NEW copy of the real prepared backend TU. No equation or
// original ABI statement is replaced. All private names below are actual source
// objects of that TU, not a reimplementation of native/kernel calls.
#include "observer_api.h"
#include "../journal.h"
namespace retirement_native {
namespace {
std::unique_ptr<walkthu_retirement::ChronologicalJournal> witnessJournal;
walkthu_retirement::Binding witnessBinding;
uint64_t witnessNativeHandle=0;
bool witnessAttempted=false,witnessSealed=false;
std::string witnessInputSha256;
std::string digestBytes(const std::string& bytes){return wb::sha256(reinterpret_cast<const uint8_t*>(bytes.data()),bytes.size());}
uint64_t positiveDecimal(const Json& value){
 require(value.is_string(),"witness-source-generation-string");const auto s=value.get<std::string>();
 require(!s.empty()&&s.size()<=20&&s[0]!='0',"witness-canonical-positive-source-generation");uint64_t n=0;
 for(char c:s){require(c>='0'&&c<='9'&&n<=(UINT64_MAX-uint64_t(c-'0'))/10,"witness-source-generation-range");n=n*10+uint64_t(c-'0');}return n;
}
bool exactInteger(const Json& value,uint64_t expected){
 return value.is_number_integer()&&!value.is_number_float()&&value>=0&&value==expected;
}
Json copySnapshot(){
 walkthu_retirement::Binding binding;walkthu_retirement::Frame frame;walkthu_retirement::Ledger ledger;
 bool broken=false;walkthu_retirement::Fault fault=walkthu_retirement::Fault::None;
 if(!witnessAttempted||!witnessBinding.owner||!walkthu_retirement::copyCurrentWitness(witnessBinding.owner,witnessBinding.sourceGeneration,binding,frame,ledger,broken,fault))
  return {{"protocol","walkthu-native-retirement-owner-snapshot/v1"},{"available",false},{"kernel_disposal_confirmed",witnessAttempted?Json(nativeOwner.closed&&!nativeOwner.active&&!nativeOwner.failed&&!current&&!wb::models()):Json(nullptr)},{"ledger",nullptr}};
 return {{"protocol","walkthu-native-retirement-owner-snapshot/v1"},{"available",true},
  {"input_freeze_sha256",witnessInputSha256},{"journal_records",witnessJournal?witnessJournal->recordsWritten():ledger.framesDrained},
  {"witness",walkthu_retirement::serialize(binding,frame,ledger,broken,fault)},
  {"kernel_disposal_confirmed",nativeOwner.closed&&!nativeOwner.active&&!nativeOwner.failed&&!current&&!wb::models()},{"witness_chain_sealed",witnessSealed},{"physical_accuracy",nullptr},{"provider_recovery_authorized",false}};
}
}
void bindAfterActualCreation(uint64_t owner,const std::string& expectedElfSha256,
 const std::string& copiedCreationSha256,const std::string& frozenInputSha256,std::ostream& stream,uint64_t cap){
 std::lock_guard<std::mutex> lock(nativeMutex);nativeOwner.owner(owner);
 require(!witnessAttempted&&nativeOwner.frames==0&&current&&wb::models(),"witness-before-any-native-frame-only");
 witnessAttempted=true;witnessNativeHandle=owner;
 require(walkthu_retirement::digest(expectedElfSha256)&&walkthu_retirement::digest(copiedCreationSha256)&&walkthu_retirement::digest(frozenInputSha256),"witness-independent-digests-required");
 require(cap>0&&cap<=128*1024*1024,"bounded-witness-journal-cap");
 wb::models()->verify();require(digestBytes(nativeCreation)==copiedCreationSha256&&response==nativeCreation,"witness-actual-copied-preframe-creation");
 const auto actual=Json::parse(nativeCreation);const auto& reg=actual.at("continuity_registration");const auto& context=actual.at("native_context");
 require(actual.at("status")=="created"&&exactInteger(actual.at("handle"),current->handle)&&context==current->genericContext&&context==wb::models()->context,"witness-actual-created-owner-context");
 require(context.at("artifact_sha256")==expectedElfSha256&&wb::selfElfDigest()==expectedElfSha256,"witness-actual-loaded-ELF-byte-identity");
 require(reg.at("contract")=="basalt-trial-continuity-registration-v1"&&reg.at("complete")==true&&
   exactInteger(reg.at("frame_sequence_at_registration"),0)&&exactInteger(reg.at("initialization_count"),1)&&
   exactInteger(reg.at("world_establishment_count"),0)&&exactInteger(reg.at("handle"),current->handle),"witness-real-preframe-registration");
 for(const char* key:{"calibration_sha256","config_sha256","image_processing_identity"})require(reg.at("context").at(key)==context.at(key),"witness-actual-registration-model");
 for(const char* key:{"source_clock","clock_epoch","frame_epoch"})require(reg.at(key)==current->scope.at(key)&&context.at(key)==current->scope.at(key),"witness-actual-registration-scope");
 require(reg.at("world_generation")==reg.at("source_owned_engine_generation"),"witness-source-world-generation");
 const auto configBytes=wb::regularFile(wb::models()->configPath().c_str(),65536);
 require(digestBytes(configBytes)==context.at("config_sha256"),"witness-loaded-config-byte-hash");
 const auto config=Json::parse(configBytes).at("value0").at("config.vio_max_iterations");
 require(exactInteger(config,7)||exactInteger(config,15),"witness-independent-loaded-maximum-index");
 witnessBinding.owner=current->estimator.get();witnessBinding.sourceGeneration=positiveDecimal(reg.at("source_owned_engine_generation"));
 witnessBinding.handle=current->handle;witnessBinding.observerEpoch=positiveDecimal(reg.at("observer_local_instance_epoch"));
 witnessBinding.diagnosticEpoch=positiveDecimal(reg.at("diagnostic_owner_epoch"));witnessBinding.configuredMaximumIndex=config.get<int32_t>();
 witnessBinding.moduleSha256=expectedElfSha256;witnessBinding.creationReceiptSha256=copiedCreationSha256;
 witnessBinding.calibrationSha256=context.at("calibration_sha256").get<std::string>();witnessBinding.configSha256=context.at("config_sha256").get<std::string>();
 witnessBinding.processingSha256=context.at("processing_implementation_sha256").get<std::string>();witnessBinding.processingIdentity=context.at("image_processing_identity").get<std::string>();
 witnessBinding.sourceClock=current->scope.at("source_clock").get<std::string>();witnessBinding.clockEpoch=current->scope.at("clock_epoch").get<std::string>();witnessBinding.frameEpoch=current->scope.at("frame_epoch").get<std::string>();
 witnessInputSha256=frozenInputSha256;
 require(walkthu_retirement::bindActualWitness(witnessBinding),"witness-one-way-preframe-bind-with-no-callback-history");
 witnessJournal=std::make_unique<walkthu_retirement::ChronologicalJournal>(witnessBinding,stream,cap);
 require(!witnessJournal->failed(),"witness-journal-ready");
}
void recordActualEmission(uint64_t owner,const std::string& copiedResponseSha256){
 std::lock_guard<std::mutex> lock(nativeMutex);nativeOwner.owner(owner);
 require(witnessAttempted&&!witnessSealed&&owner==witnessNativeHandle&&current&&witnessJournal,"witness-live-actual-owner");
 require(digestBytes(response)==copiedResponseSha256,"witness-actual-response-copy-before-next-kernel-call");
 const auto actual=Json::parse(response);require(actual.at("status")=="emitted"&&actual.contains("diagnostic_output")&&!current->pending,"witness-real-completed-emission");
 const auto& diagnostic=actual.at("diagnostic_output");
 require(exactNs(diagnostic.at("target_ns"))==current->emittedTarget&&current->emissionRevision==0,"witness-current-actual-emission-target");
 for(const char* key:{"source_clock","clock_epoch","frame_epoch"})require(diagnostic.at(key)==current->scope.at(key),"witness-emission-scope");
 require(witnessJournal->record(current->emittedTarget),"witness-chronological-journal-write-required-before-next-kernel");
}
Json sealAfterActualClose(uint64_t owner,const std::string& copiedCloseSha256,uint64_t expectedFrames){
 std::lock_guard<std::mutex> lock(nativeMutex);
 require(witnessAttempted&&!witnessSealed&&owner==witnessNativeHandle&&witnessJournal&&
   nativeOwner.closed&&!nativeOwner.active&&!nativeOwner.failed&&nativeOwner.handle==owner&&
   nativeOwner.process==getpid()&&nativeOwner.thread==std::this_thread::get_id()&&!current&&!wb::models(),"witness-after-real-kernel-owner-disposal-only");
 require(digestBytes(response)==copiedCloseSha256,"witness-actual-close-response-copy");const auto closed=Json::parse(response);
 require(closed.at("status")=="destroyed","witness-real-destroy-reply");const auto& retired=closed.at("continuity_retirement");
 require(retired.at("contract")=="basalt-trial-continuity-retirement-v1"&&retired.at("retired")==true&&retired.at("complete").is_boolean()&&
   retired.at("pending_camera_discarded")==false&&retired.at("eof_finished")==true&&
   positiveDecimal(retired.at("last_frame_sequence"))==expectedFrames,"witness-actual-EOF-retirement-and-frame-denominator");
 require(witnessJournal->recordsWritten()==expectedFrames&&!witnessJournal->failed(),"witness-all-chronological-frames-archived");
 require(walkthu_retirement::retireActualWitness(witnessBinding.owner,witnessBinding.sourceGeneration),"witness-diagnostic-retire-after-kernel");
 auto snapshot=copySnapshot();const auto& w=snapshot.at("witness");const auto& ledger=w.at("lifetime");
 require(w.at("complete")==true&&w.at("chronological_drain_complete")==true&&ledger.at("retired")==true&&
   positiveDecimal(ledger.at("frames_started"))==expectedFrames&&positiveDecimal(ledger.at("frames_completed"))==expectedFrames&&
   positiveDecimal(ledger.at("frames_drained"))==expectedFrames&&ledger.at("fault_observations")=="0"&&ledger.at("missed_drain_attempts")=="0"&&ledger.at("counter_overflow")==false,"witness-final-monotonic-closed-ledger");
 witnessSealed=true;snapshot["kernel_disposal_confirmed"]=true;snapshot["actual_close_response_sha256"]=copiedCloseSha256;
 snapshot["actual_continuity_retirement_complete"]=retired.at("complete");return snapshot;
}
Json snapshotForFailure(){std::lock_guard<std::mutex> lock(nativeMutex);return copySnapshot();}
} // namespace retirement_native
