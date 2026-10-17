# SPDX-License-Identifier: MIT
cmake_minimum_required(VERSION 3.22)
project(walkthu_retirement_native_research LANGUAGES CXX)
set(CMAKE_CXX_STANDARD 17)
set(CMAKE_CXX_STANDARD_REQUIRED ON)
set(WB_ROOT "/workspace/scratch/indoor-generic-cloud-selftest/experiments/native-basalt-jni")
set(WR_ROOT "/workspace/scratch/indoor-basalt-native-quality/experiments/basalt-retirement-witness")
set(WR_PREPARED "" CACHE PATH "Fresh alternative generated sources, separate from JNI")
if(NOT EXISTS "${WR_PREPARED}/native-derivation.json")
  message(FATAL_ERROR "Generate frozen alternative native sources before configuring")
endif()
if(ANDROID)
  message(FATAL_ERROR "Research harness is GNU/Linux only; current JNI source is unchanged")
endif()
# A genuine GNU/Linux executable, not an attempt to load Android's .so on Linux.
if(NOT CMAKE_SYSTEM_NAME STREQUAL "Linux" OR NOT CMAKE_SYSTEM_PROCESSOR MATCHES "^(x86_64|amd64)$")
  message(FATAL_ERROR "The independently planned host target is Linux x86_64 only")
endif()
include("${WB_ROOT}/prepared/inputs.cmake")
set(WB_DEPS "${WB_CACHE}/deps")
find_package(Threads REQUIRED)
add_executable(walkthu_retirement_native
  consumer.cpp
  "${WR_ROOT}/bridge.cpp"
  "${WR_PREPARED}/sqrt_keypoint_vio.cpp"
  "${WB_CACHE}/source/src/linearization/landmark_block.cpp"
  "${WB_WASM_PORT}/linearization_abs_qr.cpp"
  "${WB_WASM_PORT}/linearization_abs_sc.cpp"
  "${WB_CACHE}/source/src/linearization/linearization_base.cpp"
  "${WB_WASM_PORT}/linearization_rel_sc.cpp"
  "${WB_CACHE}/source/src/vi_estimator/ba_base.cpp"
  "${WB_CACHE}/source/src/vi_estimator/landmark_database.cpp"
  "${WB_CACHE}/source/src/vi_estimator/marg_helper.cpp"
  "${WB_CACHE}/source/src/vi_estimator/sc_ba_base.cpp"
  "${WB_CACHE}/source/src/vi_estimator/sqrt_ba_base.cpp"
  "${WB_CACHE}/source/src/utils/time_utils.cpp"
  "${WB_CACHE}/source/src/utils/vio_config.cpp"
  "${WB_CACHE}/source/src/utils/system_utils.cpp"
  "${WB_CONT}/bridge.cpp" "${WB_CONT}/residual_bridge.cpp"
  "${WB_DEPS}/fmt-extracted/fmt-11.1.4/src/format.cc"
  "${WB_FRONT_PORT}/detector-port/opencv_fast_scalar.cpp"
  "${WB_FRONT_PORT}/detector-port/basalt_detect_entry.cpp"
  "${WR_PREPARED}/backend.cpp" "${WB_ROOT}/prepared/frontend.cpp")
target_include_directories(walkthu_retirement_native PRIVATE
  "${WB_ROOT}/include" "${WB_ROOT}/prepared" "${WB_CONT}/include" "${WB_CONT}"
  "${WB_INCREMENTAL_PORT}/include" "${WB_REPO_ROOT}/experiments/basalt-vio-wasm/shim"
  "${WB_WASM_PORT}/include" "${WB_FRONT_PORT}/port/include" "${WB_FRONT_PORT}/detector-port"
  "/workspace/scratch/basalt-geometric-residual-observer-external/backend-v1/port"
  "/workspace/scratch/basalt-incremental-support-external/port"
  "${WB_REPO_ROOT}/experiments/basalt-incremental-support"
  "${WB_REPO_ROOT}/experiments/basalt-runtime/authored"
  "${WB_CACHE}/source/include" "${WB_CACHE}/headers/include"
  "${WB_DEPS}/eigen-extracted/eigen-5.0.1" "${WB_DEPS}/sophus-extracted/Sophus-1.24.6"
  "${WB_DEPS}/cereal-extracted/cereal-1.3.2/include" "${WB_DEPS}/json-extracted/json-3.11.3/include"
  "${WB_DEPS}/magic_enum-extracted/magic_enum-0.9.7/include" "${WB_DEPS}/fmt-extracted/fmt-11.1.4/include")
target_include_directories(walkthu_retirement_native PRIVATE "${CMAKE_CURRENT_SOURCE_DIR}" "${WR_ROOT}")
target_compile_definitions(walkthu_retirement_native PRIVATE BASALT_INSTANTIATIONS_DOUBLE EIGEN_DONT_PARALLELIZE NDEBUG)
target_compile_options(walkthu_retirement_native PRIVATE -std=gnu++17 -O1 -g0 -fPIC -fexceptions -frtti -pthread)
target_link_options(walkthu_retirement_native PRIVATE -Wl,--no-undefined -pthread)
target_link_libraries(walkthu_retirement_native PRIVATE dl Threads::Threads)
