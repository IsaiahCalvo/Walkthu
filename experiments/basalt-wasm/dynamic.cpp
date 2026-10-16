// Original additive ABI/fixture only. Unchanged pinned upstream SO3/preintegration.
#include "component.cpp"
extern "C" {
int bp_dynamic_predict() {
  const int code = bp_predict(); if (code) return code;
  basalt::PoseVelState<double> initial, result;
  measurement->predictState(initial, Eigen::Vector3d(0,0,-9.81), result);
  const auto matrix = result.T_w_i.so3().matrix();
  if(!matrix.allFinite())return fail(5);
  return 0;
}
double bp_rotation_value(int index) {
  if(!valid||!prediction_valid||index<0||index>=9)return std::numeric_limits<double>::quiet_NaN();
  // No separate cache: original native bp_predict may also publish a prediction.
  basalt::PoseVelState<double> initial, result;
  measurement->predictState(initial,Eigen::Vector3d(0,0,-9.81),result);
  return result.T_w_i.so3().matrix()(index/3,index%3);
}
}
#ifdef DYNAMIC_NATIVE_MAIN
int main(){
 int count=0;double max_analytic=0,max_rotation=0;
 auto check=[&](bool ok){++count;if(!ok){std::fprintf(stderr,"Dynamic native assertion %d failed\n",count);std::exit(1);}};
 const double pi=std::acos(-1.0),w=pi/2;
 const double matrices[5][9]={{0,-1,0,1,0,0,0,0,1},{0,1,0,-1,0,0,0,0,1},{1,0,0,0,0,-1,0,1,0},{0,0,1,1,0,0,0,1,0},{0,-1,0,1,0,0,0,0,1}};
 std::printf("{\"scope\":\"authored-nonzero-gyro-component-not-device\",\"cases\":[");
 for(int which=0;which<5;++which){
  check(bp_reset("1234567890123456789")==0);check(std::isnan(bp_rotation_value(0)));
  for(int i=1;i<=200;++i){
   const double gx=which==2?w:which==3&&i<=100?pi:0,gy=which==3&&i>100?pi:0,gz=which==0||which==4?w:which==1?-w:0;
   check(bp_accept(std::to_string(INT64_C(1234567890123456789)+int64_t(i)*5000000).c_str(),which==4?2:0,0,which==2||which==3?0:9.81,gx,gy,gz,"authored-body","authored-nanoseconds")==0);
  }
  check(std::isnan(bp_rotation_value(0)));check(bp_dynamic_predict()==0);check(std::strcmp(bp_watermark_decimal(),"1234567891123456789")==0);
  const double expected[6]={which==4?2/(w*w):0,which==4?2*(1/w-1/(w*w)):0,which==2||which==3?-4.905:0,which==4?2/w:0,which==4?2/w:0,which==2||which==3?-9.81:0};
  std::printf("%s{\"values\":[",which?",":"");
  for(int j=0;j<15;++j){const double actual=j<6?bp_value(j):bp_rotation_value(j-6),error=std::abs(actual-(j<6?expected[j]:matrices[which][j-6]));if(j<6)max_analytic=std::max(max_analytic,error);else max_rotation=std::max(max_rotation,error);check(std::isfinite(actual)&&error<(j<6?(which==4?2e-5:1e-9):1e-10));std::printf("%s%.17g",j?",":"",actual);}
  check(std::isnan(bp_rotation_value(-1)));check(std::isnan(bp_rotation_value(9)));std::printf("]}");
  // Native-only original ABI mixing is not exported to WASM, but must not unlock an old rotation.
  check(bp_reset("0")==0);check(bp_predict()==0);check(bp_rotation_value(0)==1);
  check(bp_accept("5000000",0,0,9.81,0,0,0.7,"authored-body","authored-nanoseconds")==0);
  check(bp_predict()==0);check(std::abs(bp_rotation_value(0)-std::cos(0.0035))<1e-12);
 }
 std::printf("],\"assertions\":%d,\"maximum_pv_analytic_error\":%.17g,\"maximum_rotation_error\":%.17g}\n",count,max_analytic,max_rotation);
}
#endif
