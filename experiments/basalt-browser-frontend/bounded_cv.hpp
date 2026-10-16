// MIT bounded image/storage adapter for actual extracted OpenCV scalar FAST.
// This deliberately supplies only the operations used by the pinned functions.
#pragma once
#include <algorithm>
#include <array>
#include <cstddef>
#include <cstdint>
#include <cstring>
#include <functional>
#include <limits>
#include <stdexcept>
#include <type_traits>
#include <vector>
namespace walkthu_bounded_cv {
using uchar=unsigned char;
inline void demand(bool value){if(!value)throw std::runtime_error("Bounded original FAST storage contract");}
struct Point2f{float x,y;};
struct KeyPoint{
 Point2f pt;float size,angle,response;int octave,class_id;
 KeyPoint(float x,float y,float size,float angle=-1,float response=0,int octave=0,int class_id=-1):pt{x,y},size(size),angle(angle),response(response),octave(octave),class_id(class_id){}
};
class Mat{
 std::vector<uchar> owned;
 const uchar* source=nullptr;
 static size_t checked(int rows,int cols,int type){demand(type==0&&rows>0&&rows<=480&&cols>0&&cols<=640);return size_t(rows)*size_t(cols);}
 public:
 int rows=0,cols=0;size_t step=0;
 Mat(int rows,int cols,int type):owned(checked(rows,cols,type)),rows(rows),cols(cols),step(cols){}
 Mat(int rows,int cols,size_t stride,const uchar* data,size_t bytes):source(data),rows(rows),cols(cols),step(stride){demand(rows>0&&rows<=480&&cols>0&&cols<=640&&stride>=size_t(cols)&&stride<=size_t(cols)+4096&&data&&bytes>=stride*size_t(rows-1)+size_t(cols));}
 template<class T=uchar>const T* ptr(int row=0)const{static_assert(std::is_same_v<T,uchar>);demand(row>=0&&row<rows);return reinterpret_cast<const T*>((source?source:owned.data())+row*step);}
 uchar* ptr(int row=0){demand(!source&&row>=0&&row<rows);return owned.data()+row*step;}
 const Mat& getMat()const{return *this;}
};
using InputArray=const Mat&;
namespace utils {
class BufferArea{
 struct Block{size_t bytes;std::function<void(void*)> assign;std::vector<std::max_align_t> memory;};
 std::vector<Block> blocks;bool committed=false;
 public:
 template<class T>void allocate(T*& ptr,size_t count){demand(!committed&&ptr==nullptr&&count>0&&count<=641&&blocks.size()<6);blocks.push_back({count*sizeof(T),[&ptr](void* p){ptr=static_cast<T*>(p);},{}});}
 void commit(){demand(!committed&&blocks.size()==6);committed=true;for(auto& b:blocks){b.memory.resize((b.bytes+sizeof(std::max_align_t)-1)/sizeof(std::max_align_t));b.assign(b.memory.data());}}
 ~BufferArea(){for(auto& b:blocks)b.assign(nullptr);}
};
}
void FAST(InputArray image,std::vector<KeyPoint>& points,int threshold,bool nonmax=true);
}
