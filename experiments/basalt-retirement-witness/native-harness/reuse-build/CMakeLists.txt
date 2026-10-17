# SPDX-License-Identifier: MIT
# Source-only selective rebuild; original GNU build/output tree is never configured or modified.
cmake_minimum_required(VERSION 3.22)
project(walkthu_retirement_reuse LANGUAGES CXX)
if(ANDROID OR NOT CMAKE_SYSTEM_NAME STREQUAL "Linux" OR NOT CMAKE_SYSTEM_PROCESSOR MATCHES "^(x86_64|amd64)$")
  message(FATAL_ERROR "GNU/Linux x86_64 research only")
endif()
set(CMAKE_CXX_STANDARD 17)
set(CMAKE_CXX_STANDARD_REQUIRED ON)
set(WR_PREPARED "" CACHE PATH "Fresh b6db/a506 generated source directory")
if(NOT EXISTS "${WR_PREPARED}/native-derivation.json")
  message(FATAL_ERROR "Require independent source derivation and outer full original perTU guard before configure")
endif()
find_package(Threads REQUIRED)
set(WR_ORIGINAL_OBJECTS
  "/workspace/scratch/native-basalt-jni-external/gnu-full-host-v1/host/CMakeFiles/walkthu_basalt_host.dir/workspace/scratch/basalt-runtime-external/source/src/linearization/landmark_block.cpp.o"
  "/workspace/scratch/native-basalt-jni-external/gnu-full-host-v1/host/CMakeFiles/walkthu_basalt_host.dir/workspace/scratch/basalt-vio-wasm-external/port/linearization_abs_qr.cpp.o"
  "/workspace/scratch/native-basalt-jni-external/gnu-full-host-v1/host/CMakeFiles/walkthu_basalt_host.dir/workspace/scratch/basalt-vio-wasm-external/port/linearization_abs_sc.cpp.o"
  "/workspace/scratch/native-basalt-jni-external/gnu-full-host-v1/host/CMakeFiles/walkthu_basalt_host.dir/workspace/scratch/basalt-runtime-external/source/src/linearization/linearization_base.cpp.o"
  "/workspace/scratch/native-basalt-jni-external/gnu-full-host-v1/host/CMakeFiles/walkthu_basalt_host.dir/workspace/scratch/basalt-vio-wasm-external/port/linearization_rel_sc.cpp.o"
  "/workspace/scratch/native-basalt-jni-external/gnu-full-host-v1/host/CMakeFiles/walkthu_basalt_host.dir/workspace/scratch/basalt-runtime-external/source/src/vi_estimator/ba_base.cpp.o"
  "/workspace/scratch/native-basalt-jni-external/gnu-full-host-v1/host/CMakeFiles/walkthu_basalt_host.dir/workspace/scratch/basalt-runtime-external/source/src/vi_estimator/landmark_database.cpp.o"
  "/workspace/scratch/native-basalt-jni-external/gnu-full-host-v1/host/CMakeFiles/walkthu_basalt_host.dir/workspace/scratch/basalt-runtime-external/source/src/vi_estimator/marg_helper.cpp.o"
  "/workspace/scratch/native-basalt-jni-external/gnu-full-host-v1/host/CMakeFiles/walkthu_basalt_host.dir/workspace/scratch/basalt-runtime-external/source/src/vi_estimator/sc_ba_base.cpp.o"
  "/workspace/scratch/native-basalt-jni-external/gnu-full-host-v1/host/CMakeFiles/walkthu_basalt_host.dir/workspace/scratch/basalt-runtime-external/source/src/vi_estimator/sqrt_ba_base.cpp.o"
  "/workspace/scratch/native-basalt-jni-external/gnu-full-host-v1/host/CMakeFiles/walkthu_basalt_host.dir/workspace/scratch/basalt-runtime-external/source/src/utils/time_utils.cpp.o"
  "/workspace/scratch/native-basalt-jni-external/gnu-full-host-v1/host/CMakeFiles/walkthu_basalt_host.dir/workspace/scratch/basalt-runtime-external/source/src/utils/vio_config.cpp.o"
  "/workspace/scratch/native-basalt-jni-external/gnu-full-host-v1/host/CMakeFiles/walkthu_basalt_host.dir/workspace/scratch/basalt-runtime-external/source/src/utils/system_utils.cpp.o"
  "/workspace/scratch/native-basalt-jni-external/gnu-full-host-v1/host/CMakeFiles/walkthu_basalt_host.dir/tmp/walkthu-basalt-solver-health-external/continuity-prepared-final-v1/bridge.cpp.o"
  "/workspace/scratch/native-basalt-jni-external/gnu-full-host-v1/host/CMakeFiles/walkthu_basalt_host.dir/tmp/walkthu-basalt-solver-health-external/continuity-prepared-final-v1/residual_bridge.cpp.o"
  "/workspace/scratch/native-basalt-jni-external/gnu-full-host-v1/host/CMakeFiles/walkthu_basalt_host.dir/workspace/scratch/basalt-runtime-external/deps/fmt-extracted/fmt-11.1.4/src/format.cc.o"
  "/workspace/scratch/native-basalt-jni-external/gnu-full-host-v1/host/CMakeFiles/walkthu_basalt_host.dir/workspace/scratch/basalt-browser-frontend-external/detector-port/opencv_fast_scalar.cpp.o"
  "/workspace/scratch/native-basalt-jni-external/gnu-full-host-v1/host/CMakeFiles/walkthu_basalt_host.dir/workspace/scratch/basalt-browser-frontend-external/detector-port/basalt_detect_entry.cpp.o"
  "/workspace/scratch/native-basalt-jni-external/gnu-full-host-v1/host/CMakeFiles/walkthu_basalt_host.dir/workspace/scratch/indoor-generic-cloud-selftest/experiments/native-basalt-jni/prepared/frontend.cpp.o"
)
set_source_files_properties(${WR_ORIGINAL_OBJECTS} PROPERTIES EXTERNAL_OBJECT TRUE GENERATED TRUE)
add_executable(walkthu_retirement_native
  "/workspace/scratch/indoor-basalt-native-quality/experiments/basalt-retirement-witness/native-harness/consumer.cpp"
  "${WR_PREPARED}/sqrt_keypoint_vio.cpp"
  "/workspace/scratch/native-basalt-jni-external/gnu-full-host-v1/host/CMakeFiles/walkthu_basalt_host.dir/workspace/scratch/basalt-runtime-external/source/src/linearization/landmark_block.cpp.o"
  "/workspace/scratch/native-basalt-jni-external/gnu-full-host-v1/host/CMakeFiles/walkthu_basalt_host.dir/workspace/scratch/basalt-vio-wasm-external/port/linearization_abs_qr.cpp.o"
  "/workspace/scratch/native-basalt-jni-external/gnu-full-host-v1/host/CMakeFiles/walkthu_basalt_host.dir/workspace/scratch/basalt-vio-wasm-external/port/linearization_abs_sc.cpp.o"
  "/workspace/scratch/native-basalt-jni-external/gnu-full-host-v1/host/CMakeFiles/walkthu_basalt_host.dir/workspace/scratch/basalt-runtime-external/source/src/linearization/linearization_base.cpp.o"
  "/workspace/scratch/native-basalt-jni-external/gnu-full-host-v1/host/CMakeFiles/walkthu_basalt_host.dir/workspace/scratch/basalt-vio-wasm-external/port/linearization_rel_sc.cpp.o"
  "/workspace/scratch/native-basalt-jni-external/gnu-full-host-v1/host/CMakeFiles/walkthu_basalt_host.dir/workspace/scratch/basalt-runtime-external/source/src/vi_estimator/ba_base.cpp.o"
  "/workspace/scratch/native-basalt-jni-external/gnu-full-host-v1/host/CMakeFiles/walkthu_basalt_host.dir/workspace/scratch/basalt-runtime-external/source/src/vi_estimator/landmark_database.cpp.o"
  "/workspace/scratch/native-basalt-jni-external/gnu-full-host-v1/host/CMakeFiles/walkthu_basalt_host.dir/workspace/scratch/basalt-runtime-external/source/src/vi_estimator/marg_helper.cpp.o"
  "/workspace/scratch/native-basalt-jni-external/gnu-full-host-v1/host/CMakeFiles/walkthu_basalt_host.dir/workspace/scratch/basalt-runtime-external/source/src/vi_estimator/sc_ba_base.cpp.o"
  "/workspace/scratch/native-basalt-jni-external/gnu-full-host-v1/host/CMakeFiles/walkthu_basalt_host.dir/workspace/scratch/basalt-runtime-external/source/src/vi_estimator/sqrt_ba_base.cpp.o"
  "/workspace/scratch/native-basalt-jni-external/gnu-full-host-v1/host/CMakeFiles/walkthu_basalt_host.dir/workspace/scratch/basalt-runtime-external/source/src/utils/time_utils.cpp.o"
  "/workspace/scratch/native-basalt-jni-external/gnu-full-host-v1/host/CMakeFiles/walkthu_basalt_host.dir/workspace/scratch/basalt-runtime-external/source/src/utils/vio_config.cpp.o"
  "/workspace/scratch/native-basalt-jni-external/gnu-full-host-v1/host/CMakeFiles/walkthu_basalt_host.dir/workspace/scratch/basalt-runtime-external/source/src/utils/system_utils.cpp.o"
  "/workspace/scratch/native-basalt-jni-external/gnu-full-host-v1/host/CMakeFiles/walkthu_basalt_host.dir/tmp/walkthu-basalt-solver-health-external/continuity-prepared-final-v1/bridge.cpp.o"
  "/workspace/scratch/native-basalt-jni-external/gnu-full-host-v1/host/CMakeFiles/walkthu_basalt_host.dir/tmp/walkthu-basalt-solver-health-external/continuity-prepared-final-v1/residual_bridge.cpp.o"
  "/workspace/scratch/native-basalt-jni-external/gnu-full-host-v1/host/CMakeFiles/walkthu_basalt_host.dir/workspace/scratch/basalt-runtime-external/deps/fmt-extracted/fmt-11.1.4/src/format.cc.o"
  "/workspace/scratch/native-basalt-jni-external/gnu-full-host-v1/host/CMakeFiles/walkthu_basalt_host.dir/workspace/scratch/basalt-browser-frontend-external/detector-port/opencv_fast_scalar.cpp.o"
  "/workspace/scratch/native-basalt-jni-external/gnu-full-host-v1/host/CMakeFiles/walkthu_basalt_host.dir/workspace/scratch/basalt-browser-frontend-external/detector-port/basalt_detect_entry.cpp.o"
  "${WR_PREPARED}/backend.cpp"
  "/workspace/scratch/native-basalt-jni-external/gnu-full-host-v1/host/CMakeFiles/walkthu_basalt_host.dir/workspace/scratch/indoor-generic-cloud-selftest/experiments/native-basalt-jni/prepared/frontend.cpp.o"
  "/workspace/scratch/indoor-basalt-native-quality/experiments/basalt-retirement-witness/bridge.cpp"
)
target_include_directories(walkthu_retirement_native PRIVATE
  "/workspace/scratch/indoor-generic-cloud-selftest/experiments/native-basalt-jni/include"
  "/workspace/scratch/indoor-generic-cloud-selftest/experiments/native-basalt-jni/prepared"
  "/tmp/walkthu-basalt-solver-health-external/continuity-prepared-final-v1/include"
  "/tmp/walkthu-basalt-solver-health-external/continuity-prepared-final-v1"
  "/workspace/scratch/basalt-vio-incremental-external/port/include"
  "/workspace/scratch/indoor-runtime/experiments/basalt-vio-wasm/shim"
  "/workspace/scratch/basalt-vio-wasm-external/port/include"
  "/workspace/scratch/basalt-browser-frontend-external/port/include"
  "/workspace/scratch/basalt-browser-frontend-external/detector-port"
  "/workspace/scratch/basalt-geometric-residual-observer-external/backend-v1/port"
  "/workspace/scratch/basalt-incremental-support-external/port"
  "/workspace/scratch/indoor-runtime/experiments/basalt-incremental-support"
  "/workspace/scratch/indoor-runtime/experiments/basalt-runtime/authored"
  "/workspace/scratch/basalt-runtime-external/source/include"
  "/workspace/scratch/basalt-runtime-external/headers/include"
  "/workspace/scratch/basalt-runtime-external/deps/eigen-extracted/eigen-5.0.1"
  "/workspace/scratch/basalt-runtime-external/deps/sophus-extracted/Sophus-1.24.6"
  "/workspace/scratch/basalt-runtime-external/deps/cereal-extracted/cereal-1.3.2/include"
  "/workspace/scratch/basalt-runtime-external/deps/json-extracted/json-3.11.3/include"
  "/workspace/scratch/basalt-runtime-external/deps/magic_enum-extracted/magic_enum-0.9.7/include"
  "/workspace/scratch/basalt-runtime-external/deps/fmt-extracted/fmt-11.1.4/include"
  "/workspace/scratch/indoor-basalt-native-quality/experiments/basalt-retirement-witness/native-harness" "/workspace/scratch/indoor-basalt-native-quality/experiments/basalt-retirement-witness")
target_compile_definitions(walkthu_retirement_native PRIVATE BASALT_INSTANTIATIONS_DOUBLE EIGEN_DONT_PARALLELIZE NDEBUG)
target_compile_options(walkthu_retirement_native PRIVATE -std=gnu++17 -O1 -g0 -fPIC -fexceptions -frtti -pthread)
target_link_options(walkthu_retirement_native PRIVATE -Wl,--no-undefined -pthread)
target_link_libraries(walkthu_retirement_native PRIVATE dl Threads::Threads)
