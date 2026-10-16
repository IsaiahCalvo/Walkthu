// Original Walkthu harness code; scoped MIT license. Dependencies keep their own terms.
#pragma once
#include <basalt/calibration/calibration.hpp>
#include <basalt/serialization/headers_serialization.h>
#include <cereal/archives/json.hpp>
#include <nlohmann/json.hpp>
#include <fstream>
#include <string>

inline basalt::Calibration<double> loadCalibration(const std::string& path,bool mono) {
 basalt::Calibration<double> calibration;
 std::ifstream file(path);if(!file)throw std::runtime_error("Missing calibration");
 cereal::JSONInputArchive archive(file);archive(calibration);
 if(mono){calibration.intrinsics.resize(1);calibration.T_i_c.resize(1);calibration.resolution.resize(1);}
 return calibration;
}
