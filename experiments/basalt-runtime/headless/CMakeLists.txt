cmake_minimum_required(VERSION 3.24)
project(walkthu_basalt_headless_subset LANGUAGES CXX)
set(CMAKE_CXX_STANDARD 17)
set(CMAKE_CXX_FLAGS_RELEASE "-O1 -DNDEBUG")
set(TBB_TEST OFF CACHE BOOL "" FORCE)
set(TBB_STRICT OFF CACHE BOOL "" FORCE)
set(TBBMALLOC_BUILD OFF CACHE BOOL "" FORCE)
set(TBBMALLOC_PROXY_BUILD OFF CACHE BOOL "" FORCE)
set(TBB_EXAMPLES OFF CACHE BOOL "" FORCE)
add_subdirectory("${DEPS}/tbb-extracted/oneTBB-2022.0.0" "${CMAKE_BINARY_DIR}/tbb" EXCLUDE_FROM_ALL)
set(FMT_TEST OFF CACHE BOOL "" FORCE)
set(FMT_DOC OFF CACHE BOOL "" FORCE)
add_subdirectory("${DEPS}/fmt-extracted/fmt-11.1.4" "${CMAKE_BINARY_DIR}/fmt" EXCLUDE_FROM_ALL)
set(SOURCES linearization/landmark_block.cpp linearization/linearization_abs_qr.cpp
 linearization/linearization_abs_sc.cpp linearization/linearization_base.cpp
 linearization/linearization_rel_sc.cpp vi_estimator/ba_base.cpp
 vi_estimator/landmark_database.cpp vi_estimator/marg_helper.cpp
 vi_estimator/sc_ba_base.cpp vi_estimator/sqrt_ba_base.cpp
 vi_estimator/sqrt_keypoint_vio.cpp utils/time_utils.cpp utils/vio_config.cpp utils/system_utils.cpp)
list(TRANSFORM SOURCES PREPEND "${BASALT_SOURCE}/src/")
add_library(basalt_headless_subset STATIC ${SOURCES})
target_compile_definitions(basalt_headless_subset PUBLIC BASALT_INSTANTIATIONS_DOUBLE EIGEN_DONT_PARALLELIZE)
target_include_directories(basalt_headless_subset PUBLIC
 "${BASALT_SOURCE}/include" "${BASALT_HEADERS}/include" "${EIGEN_SOURCE}"
 "${SOPHUS_SOURCE}" "${DEPS}/cereal-extracted/cereal-1.3.2/include"
 "${DEPS}/json-extracted/json-3.11.3/include"
 "${DEPS}/magic_enum-extracted/magic_enum-0.9.7/include")
target_link_libraries(basalt_headless_subset PUBLIC TBB::tbb fmt::fmt)
add_executable(basalt_empty_observations empty_observations.cpp)
target_link_libraries(basalt_empty_observations PRIVATE basalt_headless_subset)
