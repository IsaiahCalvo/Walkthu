// SPDX-License-Identifier: MIT
#pragma once
#include "contract.hpp"
#include "sha256.hpp"
#include <nlohmann/json.hpp>
#include <dlfcn.h>
#include <fcntl.h>
#include <sys/stat.h>
#include <fstream>
#include <memory>
#include <vector>
#include <set>
namespace wb {
using Json=nlohmann::json;
inline std::string regularFile(const char* path,size_t cap){
 int fd=open(path,O_RDONLY|O_CLOEXEC|O_NOFOLLOW);need(fd>=0,"owned-regular-file-open");
 try{struct stat before{},after{};need(fstat(fd,&before)==0&&S_ISREG(before.st_mode)&&before.st_size>0&&uint64_t(before.st_size)<=cap,"bounded-regular-file");
  std::string bytes(size_t(before.st_size),'\0');size_t at=0;while(at<bytes.size()){auto n=read(fd,&bytes[at],bytes.size()-at);need(n>0,"complete-file-read");at+=size_t(n);}
  need(fstat(fd,&after)==0&&before.st_dev==after.st_dev&&before.st_ino==after.st_ino&&before.st_size==after.st_size&&before.st_mtim.tv_sec==after.st_mtim.tv_sec&&before.st_mtim.tv_nsec==after.st_mtim.tv_nsec,"file-changed-during-read");close(fd);return bytes;
 }catch(...){close(fd);throw;}
}
inline std::string selfElfDigest(){
 Dl_info info{};need(dladdr(reinterpret_cast<void*>(&wb_create),&info)!=0&&info.dli_fname,"loaded-native-elf-path-unavailable");
 // APK-direct mappings contain '!/' and require an independently bound package
 // entry reader. This first native adapter explicitly refuses that unsupported
 // layout instead of hashing caller supplied bytes and claiming loaded identity.
 need(std::string(info.dli_fname).find("!/")==std::string::npos,"apk-direct-elf-verification-unsupported");
 auto b=regularFile(info.dli_fname,128*1024*1024);need(b.size()>=20&&b[0]==127&&b.substr(1,3)=="ELF"&&uint8_t(b[4])==2&&uint8_t(b[5])==1,"actual-elf64-little-endian");
 const auto machine=uint16_t(uint8_t(b[18]))|(uint16_t(uint8_t(b[19]))<<8);
#if defined(__aarch64__)
 need(machine==183,"loaded-arm64-elf-machine");
#elif defined(__x86_64__)
 need(machine==62,"loaded-x86-64-elf-machine");
#else
 throw std::runtime_error("unsupported-native-ABI");
#endif
 return sha256(reinterpret_cast<const uint8_t*>(b.data()),b.size());
}
inline std::string newOwnerToken(){
 int fd=open("/dev/urandom",O_RDONLY|O_CLOEXEC);need(fd>=0,"native-owner-random-source");uint8_t b[16];size_t n=0;
 while(n<sizeof b){auto got=read(fd,b+n,sizeof b-n);if(got<=0){close(fd);throw std::runtime_error("native-owner-random-read");}n+=size_t(got);}close(fd);
 std::string s;for(auto v:b){s.push_back("0123456789abcdef"[v>>4]);s.push_back("0123456789abcdef"[v&15]);}return s;
}
class ModelStore {
 std::string directory,calibration,config;
 void writeFile(const char* name,const std::string& bytes){
  const auto p=directory+"/"+name;int fd=open(p.c_str(),O_WRONLY|O_CREAT|O_EXCL|O_CLOEXEC|O_NOFOLLOW,0600);need(fd>=0,"exclusive-owned-model-create");
  try{size_t at=0;while(at<bytes.size()){auto n=write(fd,bytes.data()+at,bytes.size()-at);need(n>0,"complete-model-write");at+=size_t(n);}need(fchmod(fd,0400)==0,"read-only-model-mode");close(fd);}catch(...){close(fd);throw;}
 }
 public:
 Json context,scope;
 ModelStore(const char* parent,const uint8_t* cal,size_t cn,const uint8_t* cfg,size_t gn,const char* metadata,size_t mn){
  need(parent&&cal&&cfg&&metadata&&cn>0&&cn<=65536&&gn>0&&gn<=65536&&mn>0&&mn<=8192,"bounded-model-inputs");
  calibration.assign(reinterpret_cast<const char*>(cal),cn);config.assign(reinterpret_cast<const char*>(cfg),gn);
  // A private C++ copy is made before parsing, hashing or creating any files.
  const std::string ownedMetadata(metadata,mn);std::vector<std::set<std::string>> keys;
  auto m=Json::parse(ownedMetadata,[&](int depth,Json::parse_event_t event,Json& value){
   need(depth<=8,"model-declaration-depth");
   if(event==Json::parse_event_t::object_start)keys.emplace_back();
   if(event==Json::parse_event_t::key)need(!keys.empty()&&keys.back().insert(value.get<std::string>()).second,"duplicate-model-declaration-key");
   if(event==Json::parse_event_t::object_end)keys.pop_back();return true;
  });
  const std::vector<std::string> fields={"schema","source_clock","clock_epoch","frame_epoch","image_processing_identity","processing_implementation_sha256","profile_restart_key","calibration_sha256","config_sha256","source_vector_frame","accel_unit","gyro_unit"};
  need(m.is_object()&&m.size()==fields.size(),"exact-native-model-declaration");for(const auto& k:fields)need(m.contains(k)&&m[k].is_string(),"model-declaration-fields");
  need(m["schema"]=="walkthu-native-jni-model-declaration/v1"&&m["accel_unit"]=="m/s2"&&m["gyro_unit"]=="rad/s","explicit-model-and-units");
  for(const auto& k:fields){const auto s=m[k].get<std::string>();label(s.data(),s.size());}
  auto digest=[](const std::string& s){return s.size()==64&&s.find_first_not_of("0123456789abcdef")==std::string::npos;};
  need(digest(m["processing_implementation_sha256"])&&digest(m["calibration_sha256"])&&digest(m["config_sha256"]),"canonical-model-digests");
  need(sha256(reinterpret_cast<const uint8_t*>(calibration.data()),calibration.size())==m["calibration_sha256"]&&sha256(reinterpret_cast<const uint8_t*>(config.data()),config.size())==m["config_sha256"],"owned-model-byte-digests");
  scope={{"source_clock",m["source_clock"]},{"clock_epoch",m["clock_epoch"]},{"frame_epoch",m["frame_epoch"]}};
  context={{"schema","walkthu-owned-native-model-context/v1"},{"trust_boundary","owned-native-process-verified-model-copies"},{"artifact_sha256",selfElfDigest()},
   {"calibration_sha256",m["calibration_sha256"]},{"config_sha256",m["config_sha256"]},{"image_processing_identity",m["image_processing_identity"]},{"processing_implementation_sha256",m["processing_implementation_sha256"]},{"profile_restart_key",m["profile_restart_key"]},
   {"source_clock",m["source_clock"]},{"clock_epoch",m["clock_epoch"]},{"frame_epoch",m["frame_epoch"]},{"source_vector_frame",m["source_vector_frame"]},{"process_id",getpid()},{"owner_token",newOwnerToken()},
   {"native_qualified",false},{"physical_accuracy",nullptr},{"sensor_to_host_mapping",nullptr},{"camera_imu_mapping_qualification",nullptr},{"private_service_process_attestation",nullptr},
   {"elf_identity_scope","dladdr-regular-file-image-hash-not-package-signature-or-mapped-pages-attestation"},{"processing_qualification",nullptr},{"processing_hash_scope","caller-declared-external-processing-source-not-runtime-code-attestation"}};
  int root=open(parent,O_RDONLY|O_CLOEXEC|O_DIRECTORY|O_NOFOLLOW);need(root>=0,"owned-private-parent");struct stat st{};const bool good=fstat(root,&st)==0&&S_ISDIR(st.st_mode)&&st.st_uid==getuid()&&(st.st_mode&0077)==0;close(root);need(good,"private-parent-owner-and-mode");
  std::string pattern=std::string(parent)+"/walkthu-jni-XXXXXX";std::vector<char> buf(pattern.begin(),pattern.end());buf.push_back(0);auto p=mkdtemp(buf.data());need(p,"private-model-directory");directory=p;
  try{writeFile("calibration.json",calibration);writeFile("config.json",config);verify();}catch(...){cleanup();throw;}
 }
 void verify()const{need(regularFile(calibrationPath().c_str(),65536)==calibration&&regularFile(configPath().c_str(),65536)==config,"owned-model-copy-changed");}
 void checkScope(const wb_scope& s)const{
  wb::checkScope(s,scope.at("source_clock"),scope.at("clock_epoch"),scope.at("frame_epoch"));
 }
 std::string calibrationPath()const{return directory+"/calibration.json";}
 std::string configPath()const{return directory+"/config.json";}
 void cleanup()noexcept{if(!directory.empty()){unlink((directory+"/calibration.json").c_str());unlink((directory+"/config.json").c_str());rmdir(directory.c_str());directory.clear();}}
 ~ModelStore(){cleanup();}
};
inline std::unique_ptr<ModelStore>& models(){static std::unique_ptr<ModelStore> value;return value;}
}
