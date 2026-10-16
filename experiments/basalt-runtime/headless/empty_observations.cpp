// Authored no-camera-support counterexample; no public sensor/GT data.
#include <basalt/vi_estimator/sqrt_keypoint_vio.h>
#include <basalt/serialization/headers_serialization.h>
#include <cereal/archives/json.hpp>
#include <atomic>
#include <fstream>
#include <iostream>
#include <thread>
#include <tbb/global_control.h>

int main(int argc,char** argv) {
 if(argc!=3)return 2;
 tbb::global_control concurrency(tbb::global_control::max_allowed_parallelism,1);
 basalt::Calibration<double> calibration;
 {std::ifstream file(argv[1]);cereal::JSONInputArchive archive(file);archive(calibration);}
 basalt::VioConfig config;config.load(argv[2]);
 config.vio_debug=false;config.vio_extended_logging=false;config.vio_enforce_realtime=false;
 auto vio=std::make_shared<basalt::SqrtKeypointVioEstimator<double>>(Eigen::Vector3d(0,0,-9.81),calibration,config);
 tbb::concurrent_bounded_queue<basalt::PoseVelBiasState<double>::Ptr> outputs;
 vio->out_state_queue=&outputs;
 std::atomic<int> states=0,finite=0;
 std::thread output([&]{while(true){basalt::PoseVelBiasState<double>::Ptr state;outputs.pop(state);if(!state)break;++states;if(state->T_w_i.matrix().allFinite())++finite;}});
 vio->initialize(Eigen::Vector3d::Zero(),Eigen::Vector3d::Zero());
 std::thread imu([&]{for(int i=1;i<=300;++i){auto d=std::make_shared<basalt::ImuData<double>>();d->t_ns=int64_t(i)*5000000;d->accel=Eigen::Vector3d(0,0,9.81);d->gyro=Eigen::Vector3d::Zero();vio->imu_data_queue.push(d);}vio->imu_data_queue.push(nullptr);});
 for(int i=1;i<=20;++i){auto d=std::make_shared<basalt::OpticalFlowResult>();d->t_ns=int64_t(i)*50000000;d->observations.resize(calibration.intrinsics.size());d->pyramid_levels.resize(calibration.intrinsics.size());vio->vision_data_queue.push(d);}
 vio->vision_data_queue.push(nullptr);vio->maybe_join();vio->drain_input_queues();imu.join();output.join();
 std::cout<<"{\"source\":\"authored-static-imu-empty-observations\",\"state_outputs\":"<<states<<",\"finite_outputs\":"<<finite<<",\"visual_observations\":0,\"qualified_positions\":0,\"full_image_replay\":false}\n";
 return states>0?0:3;
}
