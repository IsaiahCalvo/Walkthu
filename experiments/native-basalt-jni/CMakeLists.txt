# SPDX-License-Identifier: MIT
cmake_minimum_required(VERSION 3.22)
project(walkthu_native_basalt LANGUAGES CXX)
set(CMAKE_CXX_STANDARD 17)
set(CMAKE_CXX_STANDARD_REQUIRED ON)
option(WB_CONTRACT_ONLY "Compile contract checks without any estimator or fake kernel" ON)
if(WB_CONTRACT_ONLY)
  find_package(Threads REQUIRED)
  add_executable(contract_controls controls/contract.cpp)
  target_include_directories(contract_controls PRIVATE include)
  target_link_libraries(contract_controls PRIVATE Threads::Threads)
  if(ANDROID)
    if(NOT WB_JNI_HEADER_DIR)
      message(FATAL_ERROR "Generate real JNI signatures with javac -h before compiling JNI")
    endif()
    add_library(jni_contract OBJECT src/jni.cpp)
    target_include_directories(jni_contract PRIVATE include "${WB_JNI_HEADER_DIR}")
    add_library(model_contract OBJECT controls/model_syntax.cpp)
    target_include_directories(model_contract PRIVATE include "${WB_JSON_INCLUDE}")
  endif()
  return()
endif()
if(NOT ANDROID OR NOT ANDROID_ABI MATCHES "^(x86_64|arm64-v8a)$")
  message(FATAL_ERROR "Full backend needs an actual NDK x86_64 or arm64-v8a target")
endif()
if(NOT WB_PREPARED OR NOT EXISTS "${WB_PREPARED}/derivation.json")
  message(FATAL_ERROR "First prepare and freeze the reversible source glue")
endif()
if(NOT WB_JNI_HEADER_DIR)
  message(FATAL_ERROR "A real javac -h header is required for the full JNI target")
endif()
include("${WB_PREPARED}/inputs.cmake")
set(WB_MATH
  "${WB_CONT}/sqrt_keypoint_vio.cpp"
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
  "${WB_CACHE}/source/src/utils/system_utils.cpp")
set(WB_DEPS "${WB_CACHE}/deps")
add_library(walkthu_basalt_jni SHARED
  ${WB_MATH}
  "${WB_CONT}/bridge.cpp" "${WB_CONT}/residual_bridge.cpp"
  "${WB_DEPS}/fmt-extracted/fmt-11.1.4/src/format.cc"
  "${WB_FRONT_PORT}/detector-port/opencv_fast_scalar.cpp"
  "${WB_FRONT_PORT}/detector-port/basalt_detect_entry.cpp"
  "${WB_PREPARED}/backend.cpp" "${WB_PREPARED}/frontend.cpp" src/jni.cpp)
target_include_directories(walkthu_basalt_jni PRIVATE
  include "${WB_JNI_HEADER_DIR}" "${WB_PREPARED}" "${WB_CONT}/include" "${WB_CONT}"
  "${WB_INCREMENTAL_PORT}/include"
  "${WB_REPO_ROOT}/experiments/basalt-vio-wasm/shim"
  "${WB_WASM_PORT}/include" "${WB_FRONT_PORT}/port/include" "${WB_FRONT_PORT}/detector-port"
  "/workspace/scratch/basalt-geometric-residual-observer-external/backend-v1/port"
  "/workspace/scratch/basalt-incremental-support-external/port"
  "${WB_REPO_ROOT}/experiments/basalt-incremental-support"
  "${WB_REPO_ROOT}/experiments/basalt-runtime/authored"
  "${WB_CACHE}/source/include" "${WB_CACHE}/headers/include"
  "${WB_DEPS}/eigen-extracted/eigen-5.0.1" "${WB_DEPS}/sophus-extracted/Sophus-1.24.6"
  "${WB_DEPS}/cereal-extracted/cereal-1.3.2/include" "${WB_DEPS}/json-extracted/json-3.11.3/include"
  "${WB_DEPS}/magic_enum-extracted/magic_enum-0.9.7/include" "${WB_DEPS}/fmt-extracted/fmt-11.1.4/include")
target_compile_definitions(walkthu_basalt_jni PRIVATE BASALT_INSTANTIATIONS_DOUBLE EIGEN_DONT_PARALLELIZE NDEBUG)
target_compile_options(walkthu_basalt_jni PRIVATE -O1 -g0 -fPIC -fexceptions -frtti)
target_link_options(walkthu_basalt_jni PRIVATE -Wl,--no-undefined -Wl,-z,max-page-size=16384
  "-Wl,--version-script=${CMAKE_CURRENT_SOURCE_DIR}/include/exports.map")
set_property(TARGET walkthu_basalt_jni APPEND PROPERTY LINK_DEPENDS "${CMAKE_CURRENT_SOURCE_DIR}/include/exports.map")
target_link_libraries(walkthu_basalt_jni PRIVATE dl log)
# This is the serial compatibility shim, not a link to stock oneTBB/OpenCV.
# Gradle registration/Service/CameraX mounting intentionally do not exist here.
