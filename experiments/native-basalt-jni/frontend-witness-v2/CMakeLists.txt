# SPDX-License-Identifier: MIT
cmake_minimum_required(VERSION 3.22)
project(walkthu_native_basalt_full LANGUAGES CXX)
set(CMAKE_CXX_STANDARD 17)
set(CMAKE_CXX_STANDARD_REQUIRED ON)
get_filename_component(WB_ROOT "${CMAKE_CURRENT_SOURCE_DIR}/.." ABSOLUTE)
# A genuine GNU/Linux executable, not an attempt to load Android's .so on Linux.
if(NOT ANDROID AND (NOT CMAKE_SYSTEM_NAME STREQUAL "Linux" OR NOT CMAKE_SYSTEM_PROCESSOR MATCHES "^(x86_64|amd64)$"))
  message(FATAL_ERROR "The independently planned host target is Linux x86_64 only")
endif()
if(NOT WB_V2_PREPARED OR NOT EXISTS "${WB_V2_PREPARED}/derivation.json" OR NOT WB_V2_JNI_HEADER_DIR)
  message(FATAL_ERROR "Fresh frozen v2 sources and actual javac -h header required")
endif()
include("${WB_V2_PREPARED}/inputs.cmake")
set(WB_DEPS "${WB_CACHE}/deps")
find_package(Threads REQUIRED)
if(NOT WB_LEGACY_JNI_HEADER_DIR)
 set(WB_LEGACY_JNI_HEADER_DIR "${WB_V2_JNI_HEADER_DIR}")
endif()
add_library(walkthu_basalt_batch_v2 SHARED
  "${WB_V2_PREPARED}/jni_v2.cpp"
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
  "${WB_CACHE}/source/src/utils/system_utils.cpp"
  "${WB_CONT}/bridge.cpp" "${WB_CONT}/residual_bridge.cpp"
  "${WB_DEPS}/fmt-extracted/fmt-11.1.4/src/format.cc"
  "${WB_FRONT_PORT}/detector-port/opencv_fast_scalar.cpp"
  "${WB_FRONT_PORT}/detector-port/basalt_detect_entry.cpp"
  "${WB_V2_PREPARED}/backend.cpp" "${WB_V2_PREPARED}/frontend.cpp")
target_include_directories(walkthu_basalt_batch_v2 PRIVATE
  "${WB_ROOT}/include" "$<$<BOOL:${ANDROID}>:${WB_LEGACY_JNI_HEADER_DIR}>" "${WB_ROOT}/prepared" "${WB_CONT}/include" "${WB_CONT}"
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
target_compile_definitions(walkthu_basalt_batch_v2 PRIVATE BASALT_INSTANTIATIONS_DOUBLE EIGEN_DONT_PARALLELIZE NDEBUG)
if(ANDROID)
 target_compile_options(walkthu_basalt_batch_v2 PRIVATE -O1 -g0 -fPIC -fexceptions -frtti)
else()
 target_compile_options(walkthu_basalt_batch_v2 PRIVATE -std=gnu++17 -O1 -g0 -fPIC -fexceptions -frtti -pthread)
endif()
target_link_options(walkthu_basalt_batch_v2 PRIVATE -Wl,--no-undefined)
target_link_libraries(walkthu_basalt_batch_v2 PRIVATE dl)

# Same DEFINE_SYMBOL as original NDK target; future reuse still requires every
# actual per-TU tool/flag/.d/header/object identity, never symbol similarity.
if(ANDROID)
 set_target_properties(walkthu_basalt_batch_v2 PROPERTIES DEFINE_SYMBOL walkthu_basalt_jni_EXPORTS)
else()
 set_target_properties(walkthu_basalt_batch_v2 PROPERTIES DEFINE_SYMBOL "")
endif()
set_source_files_properties("${WB_V2_PREPARED}/backend.cpp" "${WB_V2_PREPARED}/frontend.cpp" "${WB_V2_PREPARED}/jni_v2.cpp"
 PROPERTIES INCLUDE_DIRECTORIES "${WB_V2_PREPARED}/include;${WB_V2_PREPARED};${WB_V2_JNI_HEADER_DIR}")
target_link_options(walkthu_basalt_batch_v2 PRIVATE "-Wl,--version-script=${CMAKE_CURRENT_SOURCE_DIR}/exports.map")
set_property(TARGET walkthu_basalt_batch_v2 APPEND PROPERTY LINK_DEPENDS "${CMAKE_CURRENT_SOURCE_DIR}/exports.map")
if(ANDROID)
 target_link_options(walkthu_basalt_batch_v2 PRIVATE -Wl,-z,max-page-size=16384)
 target_link_libraries(walkthu_basalt_batch_v2 PRIVATE log)
else()
 if(NOT WB_JDK_INCLUDE_DIR OR NOT EXISTS "${WB_JDK_INCLUDE_DIR}/jni.h")
  message(FATAL_ERROR "Real host JDK JNI headers required; Android .so is not host executable")
 endif()
 target_include_directories(walkthu_basalt_batch_v2 PRIVATE "${WB_JDK_INCLUDE_DIR}" "${WB_JDK_INCLUDE_DIR}/linux")
 target_link_options(walkthu_basalt_batch_v2 PRIVATE -pthread)
 target_link_libraries(walkthu_basalt_batch_v2 PRIVATE Threads::Threads)
endif()

if(NOT ANDROID)
 add_executable(walkthu_v2_consumer consumer.cpp)
 target_include_directories(walkthu_v2_consumer PRIVATE "${WB_V2_PREPARED}/include" "${WB_ROOT}/include" "${WB_DEPS}/json-extracted/json-3.11.3/include")
 target_compile_options(walkthu_v2_consumer PRIVATE -O1 -g0 -pthread)
 target_link_libraries(walkthu_v2_consumer PRIVATE walkthu_basalt_batch_v2 dl Threads::Threads)
endif()
