// SPDX-License-Identifier: MIT
#pragma once
#include "model_store.hpp"
#include <cerrno>
#include <filesystem>
#include <ostream>
#include <streambuf>
#include <unistd.h>
namespace retirement_io {
class FdBuffer:public std::streambuf {
 int fd_;uint64_t bytes_=0,cap_;
 protected:
 std::streamsize xsputn(const char* data,std::streamsize count)override{
  if(count<0||uint64_t(count)>cap_-bytes_)return 0;
  std::streamsize at=0;while(at<count){auto n=::write(fd_,data+at,size_t(count-at));if(n<0&&errno==EINTR)continue;if(n<=0)return at;at+=n;bytes_+=uint64_t(n);}return at;
 }
 int_type overflow(int_type ch)override{if(traits_type::eq_int_type(ch,traits_type::eof()))return traits_type::not_eof(ch);char c=traits_type::to_char_type(ch);return xsputn(&c,1)==1?ch:traits_type::eof();}
 int sync()override{return ::fsync(fd_)==0?0:-1;}
 public:explicit FdBuffer(int fd,uint64_t cap):fd_(fd),cap_(cap){}
};
class ExclusiveStream {
 int fd_;FdBuffer buffer_;std::ostream stream_;bool closed_=false;
 public:
 explicit ExclusiveStream(const std::string& path,uint64_t cap=128*1024*1024):fd_(::open(path.c_str(),O_WRONLY|O_CREAT|O_EXCL|O_NOFOLLOW|O_CLOEXEC,0600)),buffer_(fd_,cap),stream_(&buffer_){wb::need(fd_>=0,"exclusive-native-harness-output");}
 std::ostream& stream(){return stream_;}
 void close(){if(closed_)return;stream_.flush();wb::need(bool(stream_)&&::fchmod(fd_,0444)==0,"native-harness-output-flush-mode");const int result=::close(fd_);closed_=true;wb::need(result==0,"native-harness-output-close");}
 ~ExclusiveStream(){if(!closed_&&fd_>=0)::close(fd_);}
};
inline std::string sha(const std::string& bytes){return wb::sha256(reinterpret_cast<const uint8_t*>(bytes.data()),bytes.size());}
inline nlohmann::json filePin(const std::string& path,size_t cap){
 int fd=::open(path.c_str(),O_RDONLY|O_NOFOLLOW|O_CLOEXEC);wb::need(fd>=0,"own-output-open-for-hash");
 try{struct stat before{},after{};wb::need(::fstat(fd,&before)==0&&S_ISREG(before.st_mode)&&before.st_size>=0&&uint64_t(before.st_size)<=cap,"bounded-own-output-including-empty-failure");
  std::string bytes(size_t(before.st_size),'\0');size_t at=0;while(at<bytes.size()){auto n=::read(fd,&bytes[at],bytes.size()-at);if(n<0&&errno==EINTR)continue;wb::need(n>0,"complete-own-output-hash-read");at+=size_t(n);}
  wb::need(::fstat(fd,&after)==0&&before.st_dev==after.st_dev&&before.st_ino==after.st_ino&&before.st_size==after.st_size&&before.st_mtim.tv_sec==after.st_mtim.tv_sec&&before.st_mtim.tv_nsec==after.st_mtim.tv_nsec,"own-output-changed-during-hash");::close(fd);fd=-1;
  return {{"path",path},{"bytes",bytes.size()},{"sha256",sha(bytes)}};
 }catch(...){if(fd>=0)::close(fd);throw;}
}
inline void writeFresh(const std::string& path,const std::string& bytes){ExclusiveStream out(path);out.stream().write(bytes.data(),std::streamsize(bytes.size()));out.close();}
inline std::string frozenFile(const nlohmann::json& pin,size_t cap){
 wb::need(pin.is_object()&&pin.size()==3&&pin.contains("path")&&pin.contains("sha256")&&pin.contains("bytes"),"exact-native-input-file-pin");
 const auto path=pin.at("path").get<std::string>();wb::need(!path.empty()&&path[0]=='/',"absolute-native-frozen-input");
 const auto bytes=wb::regularFile(path.c_str(),cap);wb::need(pin.at("bytes").is_number_integer()&&pin.at("bytes")>=0&&pin.at("bytes")==bytes.size()&&pin.at("sha256")==sha(bytes),"native-input-pin-body-match");return bytes;
}
inline void freshDirectory(const std::string& path){wb::need(!path.empty()&&path[0]=='/'&&::mkdir(path.c_str(),0700)==0,"fresh-private-native-harness-output-directory");}
}
