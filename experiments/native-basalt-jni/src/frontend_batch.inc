// SPDX-License-Identifier: MIT
#include "batch.h"
#include <cstring>
namespace {
Json frontOwned(Json cmd){auto b=cmd.dump();auto p=walkthu_front_alloc(b.size());std::memcpy(reinterpret_cast<void*>(p),b.data(),b.size());
 try{walkthu_front_call(p,b.size());walkthu_front_free(p);}catch(...){walkthu_front_free(p);throw;}return Json::parse(response);
}
}
nlohmann::json wb_front_create(){return frontOwned(Json{{"action","create"}});}
nlohmann::json wb_front_frame(const wb_frame& f,const nlohmann::json& owner){
 for(uint32_t y=0;y<f.height;++y)std::memcpy(pixels.data()+y*f.width,f.gray+size_t(y)*f.row_stride,f.width);
 return frontOwned(Json{{"action","frame"},{"source_ns",std::to_string(f.source_ns)},{"ordinal",f.ordinal},{"width",f.width},{"height",f.height},{"bytes",f.width*f.height},{"capture_id",std::string(f.capture_id,f.capture_id_bytes)},{"source_clock",owner.at("source_clock")},{"clock_epoch",owner.at("clock_epoch")},{"frame_epoch",owner.at("frame_epoch")}});
}
void wb_front_close(){frontOwned(Json{{"action","finish"}});}
