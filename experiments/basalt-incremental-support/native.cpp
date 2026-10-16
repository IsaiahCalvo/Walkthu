// Original MIT interactive stdin/ACK harness for the actual persistent C ABI.
#include <cstdint>
#include <cstring>
#include <filesystem>
#include <iostream>
#include <stdexcept>
#include <string>
const char* walkthu_native_calibration=nullptr;
const char* walkthu_native_config=nullptr;
extern "C" uintptr_t walkthu_alloc(uint32_t);
extern "C" int walkthu_free(uintptr_t);
extern "C" int walkthu_call(uintptr_t,uint32_t);
extern "C" uintptr_t walkthu_result_ptr();
extern "C" uint32_t walkthu_result_len();
int main(int argc,char**argv) {
  if(argc!=3)return 2;
  for(int index=1;index<3;++index)
    if(!std::filesystem::is_regular_file(argv[index])||std::filesystem::file_size(argv[index])>1024*1024)
      throw std::runtime_error("Only bounded explicit calibration/config required");
  walkthu_native_calibration=argv[1];walkthu_native_config=argv[2];
  std::string line;
  while(true) {
    line.clear();char character;bool received=false;
    while(std::cin.get(character)) {
      received=true;if(character=='\n')break;
      if(line.size()>=1024*1024)throw std::runtime_error("Bounded ABI line required");
      line.push_back(character);
    }
    if(!received&&line.empty())break;
    if(line.empty())throw std::runtime_error("Bounded ABI line required");
    auto pointer=walkthu_alloc(static_cast<uint32_t>(line.size()));
    std::memcpy(reinterpret_cast<void*>(pointer),line.data(),line.size());
    walkthu_call(pointer,static_cast<uint32_t>(line.size()));
    const auto length=walkthu_result_len();
    if(length==0||length>1024*1024)throw std::runtime_error("Bounded actual response required");
    std::string response(reinterpret_cast<const char*>(walkthu_result_ptr()),length);
    walkthu_free(pointer);
    // Original estimator initialization stdout can contain matrices; the caller
    // retains that external raw log and recognizes only this response prefix.
    std::cout<<"WALKTHU_RESPONSE "<<response<<'\n'<<std::flush;
  }
}
