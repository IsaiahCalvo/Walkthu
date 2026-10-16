# Import the genuine packaged glog/gflags/Unwind targets while the caller's real
# relocated module path is visible. CeresConfig later replaces that path locally.
# No FOUND variables, fake/alias targets or packaged source are changed here.
find_package(glog 0.6.0 CONFIG REQUIRED)
if(NOT TARGET glog::glog OR NOT TARGET unwind::unwind)
  message(FATAL_ERROR "Original glog and Unwind targets did not load")
endif()
