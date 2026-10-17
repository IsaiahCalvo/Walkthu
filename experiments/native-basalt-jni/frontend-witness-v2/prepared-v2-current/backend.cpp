// Original MIT thin ABI. All numerical work calls the actual incremental Basalt.
#include "common.h"
#include "bridge.h"
#include "diagnostics.h"
#include "residual_integration.h"
// BEGIN WALKTHU CONTINUITY ADDITION
#include "continuity_collector.h"
#include "native_context_adapter.h"
// END WALKTHU CONTINUITY ADDITION


#ifdef WALKTHU_NATIVE_HARNESS
extern const char* walkthu_native_calibration;
extern const char* walkthu_native_config;
#endif
#include <basalt/vi_estimator/sqrt_keypoint_vio.h>
#include <tbb/global_control.h>
#include <chrono>
#include <algorithm>
#include <cmath>
#include <cstdlib>
#include <cstring>
#include <limits>
#include <map>
#include <memory>
#include <set>
#include <stdexcept>
#include <vector>

using Json = nlohmann::json;
using Estimator = basalt::SqrtKeypointVioEstimator<double>;
constexpr size_t kTextCap = 1024 * 1024;
static std::map<uintptr_t, size_t> allocations;
static std::string response;
static std::string requestId;
static int64_t lastRequest = -1;
static uint32_t nextHandle = 1;
static std::set<std::string> usedWorlds;

static void require(bool valid, const char* reason) {
  if (!valid) throw std::runtime_error(reason); // terminal host failure, no fake catch
}
static std::string text(const Json& value) {
  require(value.is_string(), "text-required");
  const auto result = value.get<std::string>();
  require(!result.empty() && result.size() <= 256, "text-size");
  return result;
}
static int64_t exactNs(const Json& value) {
  const auto raw = text(value);
  require(raw.size() <= 19 && (raw.size() == 1 || raw.front() != '0'), "canonical-ns");
  int64_t result = 0;
  for (const auto character : raw) {
    require(character >= '0' && character <= '9', "canonical-ns");
    const int digit = character - '0';
    require(result <= (std::numeric_limits<int64_t>::max() - digit) / 10, "ns-overflow");
    result = result * 10 + digit;
  }
  return result;
}
static uint32_t exactId(const Json& value) {
  require(value.is_number_integer() && !value.is_number_float() && value >= 0 && value <= 2147483647, "exact-int32-id");
  return value.get<uint32_t>();
}
static Json parse(const char* bytes, size_t length) {
  require(length > 0 && length <= kTextCap, "input-cap");
  std::vector<std::set<std::string>> objects;
  return Json::parse(bytes, bytes + length, [&](int depth, Json::parse_event_t event, Json& value) {
    require(depth <= 16, "json-depth");
    if (event == Json::parse_event_t::object_start) objects.emplace_back();
    if (event == Json::parse_event_t::key) {
      require(!objects.empty() && objects.back().insert(value.get<std::string>()).second, "duplicate-json-key");
    }
    if (event == Json::parse_event_t::object_end) { require(!objects.empty(), "json-object-state"); objects.pop_back(); }
    return true;
  });
}
static Eigen::Vector3d vector3(const Json& value) {
  require(value.is_array() && value.size() == 3, "vector-shape");
  for (const auto& item : value) require(item.is_number() && !item.is_boolean(), "numeric-vector");
  Eigen::Vector3d result(value[0].get<double>(), value[1].get<double>(), value[2].get<double>());
  require(result.allFinite(), "finite-vector");
  return result;
}
static int64_t steadyNs() {
  return std::chrono::duration_cast<std::chrono::nanoseconds>(std::chrono::steady_clock::now().time_since_epoch()).count();
}
struct Support {
  int count = 0, shared = 0;
  double area = 0;
  std::string capture;
  bool lost = false;
  bool sourceValid = false;
};
struct Session {
  tbb::global_control concurrency{tbb::global_control::max_allowed_parallelism, 1};
  tbb::concurrent_bounded_queue<basalt::PoseVelBiasState<double>::Ptr> outputs;
  std::unique_ptr<Estimator> estimator;
  basalt::Calibration<double> calibration;
  Json scope;
  Json genericContext;
  uint32_t handle = 0;
  bool failed = false, closed = false, everSupported = false, supportLost = false, diagnosticLost = false;
  int64_t ingested = -1, consumed = -1, maximumConsumedGap = 0, emittedTarget = -1, emittedSteady = -1;
  int emissionRevision = -1;
  basalt::OpticalFlowResult::Ptr pending;
  std::string pendingCanonical, lastCanonical;
  Support pendingSupport;
  std::set<std::pair<size_t, size_t>> previousIds;
  std::set<std::string> captures;
};
static std::unique_ptr<Session> current;

extern "C" void walkthu_basalt_raw_imu(int64_t source) {
  require(current && source >= 0, "observer-without-session");
  require(current->consumed < 0 || source > current->consumed, "consumption-clock-order");
  if (current->consumed >= 0) current->maximumConsumedGap = std::max(current->maximumConsumedGap, source - current->consumed);
  current->consumed = source;
}
extern "C" void walkthu_basalt_emit(int64_t target) {
  require(current && current->pending && current->pending->t_ns == target, "unexpected-emission-target");
  current->emissionRevision = current->emittedTarget == target ? current->emissionRevision + 1 : 0;
  current->emittedTarget = target;
  current->emittedSteady = steadyNs();
}
static int reply(const char* status, int code, Json extra = Json::object()) {
  extra["request_id"] = requestId;
  extra["status"] = status;
  extra["native_qualified_position"] = false;
  extra["metric_pose"] = nullptr;
  extra["walking_heading"] = nullptr;
  extra["physical_floor"] = nullptr;
  extra["ingested_imu_ns"] = current && current->ingested >= 0 ? Json(std::to_string(current->ingested)) : Json(nullptr);
  extra["consumed_imu_ns"] = current && current->consumed >= 0 ? Json(std::to_string(current->consumed)) : Json(nullptr);
  if (current) for (const auto* key : {"source_clock", "clock_epoch", "frame_epoch"}) extra[key] = current->scope.at(key);
  response = extra.dump();
  require(response.size() <= kTextCap, "response-cap");
  return code;
}
static int invalid(const char* reason) {
  if (current) current->failed = true;
  return reply("invalid", -1, Json{{"reason", reason}});
}
static void scope(const Json& command) {
  require(current && exactId(command.at("handle")) == current->handle, "invalid-handle");
  for (const auto* key : {"source_clock", "clock_epoch", "frame_epoch"})
    require(command.at(key) == current->scope.at(key), "source-scope-change");
}
static int camera(const Json& command) {
  auto identity = command;
  for (const auto* key : {"request_id", "action", "handle"}) identity.erase(key);
  const auto canonical = identity.dump();
  if (current->pending) {
    if (canonical == current->pendingCanonical) return reply("duplicate-pending", 2);
    return reply("backpressure", 4, Json{{"reason", "one-pending-camera"}});
  }
  if (canonical == current->lastCanonical) return reply("duplicate", 2);
  const int64_t target = exactNs(command.at("source_ns"));
  require(command.at("source_valid").is_boolean(), "explicit-software-source-validity-required");
  if (command.at("source_valid") != true) return invalid("source-failure-reset-required");
  auto frame = std::make_shared<basalt::OpticalFlowResult>(); frame->t_ns = target;
  const auto& observations = command.at("observations");
  require(observations.is_array() && observations.size() == current->calibration.intrinsics.size(), "camera-cardinality");
  frame->observations.resize(observations.size()); frame->pyramid_levels.resize(observations.size());
  Support support; support.capture = text(command.at("capture_id")); support.sourceValid = true;
  if (current->captures.count(support.capture)) return invalid("capture-id-reuse");
  std::set<std::pair<size_t, size_t>> ids;
  for (size_t c = 0; c < observations.size(); ++c) {
    require(observations[c].is_array() && observations[c].size() <= 512, "observation-cap");
    double minX = 1e20, minY = 1e20, maxX = -1e20, maxY = -1e20;
    for (const auto& point : observations[c]) {
      require(point.is_array() && point.size() == 3, "feature-tuple");
      const auto id = exactId(point[0]);
      require(point[1].is_number() && point[2].is_number(), "feature-coordinates");
      const double x = point[1].get<double>(), y = point[2].get<double>();
      require(std::isfinite(x) && std::isfinite(y) && x >= 0 && y >= 0 &&
        x < current->calibration.resolution[c].x() && y < current->calibration.resolution[c].y() && ids.insert({c, id}).second, "feature-bounds-or-duplicate");
      Eigen::AffineCompact2f affine = Eigen::AffineCompact2f::Identity();
      affine.translation() = Eigen::Vector2f(x, y);
      frame->observations[c][id] = affine; frame->pyramid_levels[c][id] = 0;
      minX = std::min(minX, x); maxX = std::max(maxX, x); minY = std::min(minY, y); maxY = std::max(maxY, y);
      ++support.count;
    }
    if (maxX >= minX && maxY >= minY) support.area = std::max(support.area,
      (maxX - minX) * (maxY - minY) / double(current->calibration.resolution[c].prod()));
  }
  for (const auto& id : ids) if (current->previousIds.count(id)) ++support.shared;
  // Current visual support is diagnostic. The strict versioned leaf owns
  // eligible-to-lost stickiness; fatal source/clock integrity remains below.
  support.lost = false;
  require(current->captures.size() < 100000, "capture-history-cap");
  current->captures.insert(support.capture); current->previousIds = std::move(ids);
  current->pending = frame; current->pendingCanonical = canonical; current->pendingSupport = support;
  return reply("accepted-camera", 0);
}
static int pump() {
  if (!current->pending) return reply("waiting-camera", 1);
  const auto status = current->estimator->pumpOneTarget(current->pending);
  if (status == Estimator::PumpStatus::WaitingImu) return reply("waiting-imu", 1);
  if (status == Estimator::PumpStatus::WaitingOutput) return reply("backpressure", 4);
  if (status != Estimator::PumpStatus::Emitted) return invalid("kernel-pump-rejected");
  basalt::PoseVelBiasState<double>::Ptr state;
  require(current->outputs.try_pop(state) && state && current->outputs.empty(), "one-target-one-state");
  const int64_t receipt = steadyNs(), target = state->t_ns;
  require(target == current->pending->t_ns && current->emittedTarget == target, "state-target-mismatch");
  const auto& support = current->pendingSupport;
  const bool finite = state->T_w_i.matrix().allFinite();
  const bool clock = current->consumed >= target && current->consumed - target <= 10000000 &&
    current->emissionRevision == 0 && receipt >= current->emittedSteady && current->emittedSteady >= 0;
  if (!finite || !clock || current->maximumConsumedGap > 20000000) current->diagnosticLost = true;
  const bool authored = current->scope.at("qualification") == "authored-simulation-only";
  const bool eligible = authored && support.sourceValid && finite && clock && !current->diagnosticLost && !support.lost && support.count >= 30 && support.shared >= 30 && support.area >= .05;
  Json value{{"target_ns", std::to_string(target)}, {"consumed_imu_ns", std::to_string(current->consumed)},
    {"emission_steady_ns", std::to_string(current->emittedSteady)}, {"receipt_steady_ns", std::to_string(receipt)},
    {"revision", current->emissionRevision}, {"capture_id", support.capture},
    {"source_clock", current->scope["source_clock"]}, {"clock_epoch", current->scope["clock_epoch"]},
    {"frame_epoch", current->scope["frame_epoch"]}, {"frame", "Basalt-local-world-from-IMU-body-T_world_imu"},
    {"units", "m"}, {"sensor_to_host_mapping", nullptr}, {"native_build", nullptr}, {"physical_up_qualification", nullptr},
    {"support_count", support.count}, {"persistent_ids", support.shared}, {"pixel_bbox_area_ratio", support.area},
    {"source_valid", support.sourceValid}, {"source_integrity_basis", "caller-declared-software-gates-not-native-capture-attestation"},
    {"support_lost", support.lost || current->diagnosticLost},
    {"support_lifecycle_contract", "strict-leaf-eligible-sticky-v1"},
    {"synthetic_support_eligible", eligible}, {"native_qualified_position", false}, {"finite", finite},
    {"graph_health", nullptr}, {"optimizer_health", nullptr}, {"maximum_consumed_imu_gap_ns", std::to_string(current->maximumConsumedGap)}};
  if (finite) {
    const auto p = state->T_w_i.translation(); const auto q = state->T_w_i.unit_quaternion();
    value["position"] = Json::array({p.x(), p.y(), p.z()}); value["quaternion_wxyz"] = Json::array({q.w(), q.x(), q.y(), q.z()});
  } else { value["position"] = nullptr; value["quaternion_wxyz"] = nullptr; }
  auto observerPacket = walkthu_observer::collector().take(current->estimator.get(), target);
  value["source_support_observer"] = walkthu_incremental_support::encode(
      std::move(observerPacket), current->scope, current->handle);
  value["current_observation_reprojection"] = walkthu_geometric::optional_extension(
      current->estimator.get(), target, value.at("source_support_observer"),
      walkthu_geometric::Context{current->genericContext.at("calibration_sha256").get<std::string>(),
        current->genericContext.at("config_sha256").get<std::string>(),
        current->scope.at("frame_epoch").get<std::string>()+":"+std::to_string(current->handle),
        current->genericContext.at("image_processing_identity").get<std::string>()});
  value["native_context"] = current->genericContext;

// BEGIN WALKTHU CONTINUITY ADDITION
  value["solver_continuity"] = walkthu_continuity::collector().seal(
    current->estimator.get(), target, value.at("source_support_observer"), current->handle, current->scope, value.at("current_observation_reprojection"));
// END WALKTHU CONTINUITY ADDITION
  current->lastCanonical = current->pendingCanonical; current->pending.reset(); current->pendingCanonical.clear();
  return reply("emitted", 0, Json{{"diagnostic_output", value}});
}

extern "C" uintptr_t walkthu_alloc(uint32_t bytes) {
  require(bytes > 0 && bytes <= kTextCap && allocations.size() < 4, "allocation-cap");
  void* pointer = std::malloc(bytes); require(pointer != nullptr, "allocation-failed");
  const auto address = reinterpret_cast<uintptr_t>(pointer); allocations[address] = bytes; return address;
}
extern "C" int walkthu_free(uintptr_t address) {
  const auto found = allocations.find(address); require(found != allocations.end(), "unknown-allocation");
  std::free(reinterpret_cast<void*>(address)); allocations.erase(found); return 0;
}
extern "C" uintptr_t walkthu_result_ptr() { return reinterpret_cast<uintptr_t>(response.data()); }
extern "C" uint32_t walkthu_result_len() { require(response.size() <= kTextCap, "response-cap"); return uint32_t(response.size()); }
extern "C" int walkthu_call(uintptr_t address, uint32_t length) {
  const auto found = allocations.find(address);
  require(found != allocations.end() && length <= found->second, "input-allocation-range");
  const auto command = parse(reinterpret_cast<const char*>(address), length);
  require(command.is_object(), "command-object");
  const auto action = text(command.at("action"));
  const auto request = exactNs(command.at("request_id"));
  require(request > lastRequest, "request-reuse-or-order"); lastRequest = request;
  requestId = command.at("request_id").get<std::string>();
  std::set<std::string> keys{"action", "request_id"};
  if (action == "create") keys.insert({"mode", "source_clock", "clock_epoch", "frame_epoch", "qualification"});
  else keys.insert({"handle", "source_clock", "clock_epoch", "frame_epoch"});
  if (action == "imu") keys.insert({"source_ns", "accel", "gyro"});
  if (action == "camera") keys.insert({"source_ns", "capture_id", "observations", "source_valid"});
  for (auto entry = command.begin(); entry != command.end(); ++entry) require(keys.count(entry.key()), "unknown-command-field");
  if (action == "create") {
    require(!current && usedWorlds.empty() && nextHandle == 1, "generic-requires-fresh-module-instance");
    const auto mode = text(command.at("mode")); require(mode == "mono" || mode == "stereo", "mode");
    for (const auto* key : {"source_clock", "clock_epoch", "frame_epoch", "qualification"}) text(command.at(key));
    require(command["qualification"] == "authored-simulation-only" || command["qualification"] == "unqualified-source", "source-role");
    require(!usedWorlds.count(command["frame_epoch"].get<std::string>()), "world-epoch-reuse");
    auto session = std::make_unique<Session>(); session->scope = Json::object();
    for (const auto* key : {"source_clock", "clock_epoch", "frame_epoch", "qualification"}) session->scope[key] = command.at(key);
    session->genericContext = walkthu_generic::load(parse, session->scope);
    #ifdef WALKTHU_NATIVE_HARNESS
    session->calibration = loadCalibration(walkthu_native_calibration, mode == "mono");
#else
    session->calibration = loadCalibration(wb::models()->calibrationPath(), mode == "mono");
#endif
    require(session->calibration.intrinsics.size() == (mode == "mono" ? 1 : 2) &&
      session->calibration.T_i_c.size() == session->calibration.intrinsics.size() &&
      session->calibration.resolution.size() == session->calibration.intrinsics.size(), "calibration-cardinality");
    for (size_t i = 0; i < session->calibration.intrinsics.size(); ++i) {
      const auto dimensions = session->calibration.resolution[i];
      const auto parameters = session->calibration.intrinsics[i].getParam();
      require(dimensions.x() > 0 && dimensions.y() > 0 && dimensions.x() <= 16384 && dimensions.y() <= 16384 &&
        session->calibration.T_i_c[i].matrix().allFinite(), "calibration-geometry");
      require(parameters.size() >= 4 && parameters.allFinite() && parameters[0] > 0 && parameters[1] > 0, "calibration-intrinsics");
    }
    const auto& calibration = session->calibration;
    require(std::isfinite(calibration.imu_update_rate) && calibration.imu_update_rate > 0 && calibration.imu_update_rate <= 10000 &&
      calibration.calib_accel_bias.getParam().allFinite() && calibration.calib_gyro_bias.getParam().allFinite(), "imu-calibration-domain");
    for (const auto* noise : {&calibration.accel_noise_std, &calibration.gyro_noise_std, &calibration.accel_bias_std, &calibration.gyro_bias_std})
      require(noise->allFinite() && (noise->array() > 0).all(), "positive-finite-noise-required");
    basalt::VioConfig config;
#ifdef WALKTHU_NATIVE_HARNESS
    config.load(walkthu_native_config);
#else
    config.load(wb::models()->configPath());
#endif
    config.vio_debug = false; config.vio_extended_logging = false; config.vio_enforce_realtime = false;
    session->outputs.set_capacity(16); session->handle = nextHandle++;
    session->estimator = std::make_unique<Estimator>(Eigen::Vector3d(0, 0, -9.81), session->calibration, config);
    require(walkthu_observer::callbackFaults() == 0, "observer-fault-requires-fresh-module");
    require(walkthu_observer::collector().start(session->estimator.get()), "observer-registration-failed");
    walkthu_geometric::register_actual_engine(session->estimator.get());
// BEGIN WALKTHU CONTINUITY ADDITION
    require(walkthu_continuity::collector().start(session->estimator.get()), "continuity-registration-failed");
// END WALKTHU CONTINUITY ADDITION

    session->estimator->out_state_queue = &session->outputs;
    session->estimator->initialize(Eigen::Vector3d::Zero(), Eigen::Vector3d::Zero());
    usedWorlds.insert(command["frame_epoch"].get<std::string>()); current = std::move(session);
// BEGIN WALKTHU CONTINUITY ADDITION
    const auto continuity_registration = walkthu_continuity::collector().registration(
      current->estimator.get(), walkthu_observer::collector().registeredEpoch(current->estimator.get()),
      walkthu_geometric::collector().registeredEpoch(current->estimator.get()), current->handle, current->scope,
      walkthu_generic::model(current->genericContext));
    require(continuity_registration.is_object() && continuity_registration.at("complete")==true, "continuity-creation-binding-failed");
// END WALKTHU CONTINUITY ADDITION

    return reply("created", 0, Json{{"handle", current->handle}, {"continuity_registration",continuity_registration}, {"native_context",current->genericContext}});
  }
  scope(command);
  if (action == "destroy") {
    require(current->outputs.empty(), "observer-destroy-requires-drained-output");
    require(walkthu_observer::collector().retire(current->estimator.get()), "observer-retire-requires-drained-metadata");
    walkthu_geometric::retire_actual_engine(current->estimator.get());
// BEGIN WALKTHU CONTINUITY ADDITION
    auto continuity_retirement = walkthu_continuity::collector().retirement(current->estimator.get());
    require(continuity_retirement.is_object() && continuity_retirement.at("retired")==true, "continuity-retire-failed");
    continuity_retirement["pending_camera_discarded"] = bool(current->pending);
    continuity_retirement["eof_finished"] = current->closed;
    if (current->pending) continuity_retirement["complete"] = false;
// END WALKTHU CONTINUITY ADDITION

    current.reset(); return reply("destroyed", 0, Json{{"continuity_retirement",continuity_retirement}});
  }
  if (current->failed) return reply("failed-reset-required", -1);
  if (current->closed) return reply("closed", 3);
  if (action == "imu") {
    auto data = std::make_shared<basalt::ImuData<double>>(); data->t_ns = exactNs(command.at("source_ns"));
    data->accel = vector3(command.at("accel")); data->gyro = vector3(command.at("gyro"));
    const auto status = current->estimator->ingestIncrementalImu(data);
    if (status == Estimator::InputStatus::Duplicate) return reply("duplicate", 2);
    if (status != Estimator::InputStatus::Accepted) return invalid("kernel-imu-rejected");
    current->ingested = data->t_ns; return reply("accepted-imu", 0);
  }
  if (action == "camera") return camera(command);
  if (action == "pump") return pump();
  if (action == "finish") {
    if (current->pending) return invalid("pending-target-without-support-at-eof");
    if (!current->estimator->finishIncremental()) return reply("backpressure", 4);
    basalt::PoseVelBiasState<double>::Ptr end;
    require(current->outputs.try_pop(end) && !end && current->outputs.empty(), "explicit-eof-sentinel");
    current->closed = true; return reply("finished", 0);
  }
  return invalid("unknown-action");
}

// SPDX-License-Identifier: MIT
// Appended to the original wrapper TU: direct incremental IMU ingestion, with
// original camera/pump/observer functions and one bounded diagnostic per call.
#include "model_store.hpp"
#include "reply_buffer.hpp"
#include "witness.hpp"
#include <exception>
#include <mutex>
namespace {
wb::Contract nativeOwner;
std::mutex nativeMutex;
std::string nativeCreation;
uint64_t nativeRequests=0;
Json nativeFrontendWitness=nullptr;
Json callOwned(Json cmd){
 cmd["request_id"]=std::to_string(nativeRequests++);
 if(cmd.at("action")!="create"){cmd["handle"]=current->handle;for(const char* k:{"source_clock","clock_epoch","frame_epoch"})cmd[k]=current->scope.at(k);}
 auto bytes=cmd.dump();auto p=walkthu_alloc(bytes.size());std::memcpy(reinterpret_cast<void*>(p),bytes.data(),bytes.size());
 try{walkthu_call(p,bytes.size());walkthu_free(p);}catch(...){walkthu_free(p);throw;}
 return Json::parse(response);
}
void ingestTyped(const wb_imu* values,size_t count){
 nativeOwner.batch(values,count);
 for(size_t i=0;i<count;++i){auto data=std::make_shared<basalt::ImuData<double>>();data->t_ns=values[i].source_ns;
  for(int k=0;k<3;++k){data->accel[k]=values[i].accel[k];data->gyro[k]=values[i].gyro[k];}
  require(current->estimator->ingestIncrementalImu(data)==Estimator::InputStatus::Accepted,"typed-kernel-imu-rejected");current->ingested=data->t_ns;nativeOwner.last_imu=data->t_ns;
 }
}
template<class F>int boundedNative(wb_reply* out,F body)noexcept{
 std::lock_guard<std::mutex> lock(nativeMutex);
 if(!wb::replyAvailable(nativeOwner,out))return -1;
 std::string nativeReply;
 try{body();wb::need(response.size()<=WB_MAX_REPLY,"native-response-cap");nativeReply=response;out->code=0;}
 catch(const std::exception& e){nativeOwner.poison();nativeReply=Json{{"status","failed-reset-required"},{"reason",e.what()},{"native_qualified_position",false},{"metric_pose",nullptr}}.dump();out->code=-1;}
 catch(...){nativeOwner.poison();nativeReply="{\"status\":\"failed-reset-required\",\"reason\":\"unknown-native-exception\",\"native_qualified_position\":false,\"metric_pose\":null}";out->code=-1;}
 *out=wb::publishReply(std::move(nativeReply),out->code);return out->code;
}
}
// Frontend wrappers are in a separate TU; the original detector/math is shared.
extern nlohmann::json wb_front_create();
extern nlohmann::json wb_front_frame(const wb_frame&,const nlohmann::json&);
extern void wb_front_close();
extern "C" int32_t wb_create(const char* parent,const uint8_t* cal,size_t cn,const uint8_t* cfg,size_t gn,const char* metadata,size_t mn,uint64_t* handle,wb_reply* out){
 return boundedNative(out,[&]{wb::need(handle,"owned-handle-output");*handle=0;nativeOwner.claim();
  wb::models()=std::make_unique<wb::ModelStore>(parent,cal,cn,cfg,gn,metadata,mn);
  Json command=wb::models()->scope;command["action"]="create";command["mode"]="mono";command["qualification"]="unqualified-source";
  auto created=callOwned(command);require(created.at("status")=="created","native-create-not-fulfilled");
  auto front=wb_front_create();require(front.at("status")=="ready","native-frontend-not-ready");wb::models()->verify();
  created["native_frontend"]=front;created["native_runtime_contract"]="walkthu-native-jni-batch/v2";created["fresh_private_service_process_required"]=true;
  response=created.dump();nativeCreation=response;*handle=nativeOwner.handle;
 });
}
extern "C" int32_t wb_submit(uint64_t handle,const wb_frame* f,const wb_imu* values,size_t count,wb_reply* out){
 return boundedNative(out,[&]{nativeOwner.owner(handle);wb::need(f,"frame-required");wb::models()->verify();
  wb::models()->checkScope(f->scope);nativeOwner.frame(*f,current->calibration.resolution[0].x(),current->calibration.resolution[0].y());nativeOwner.batch(values,count);
  if(current->pending){reply("backpressure",4,Json{{"reason","one-pending-camera"}});response=wb2::envelope(response,nativeFrontendWitness);return;}
  std::vector<wb_imu> ownedImu;if(count)ownedImu.assign(values,values+count);
  wb2::OwnedFrame ownedFrame(*f);wb::models()->checkScope(ownedFrame.frame.scope);nativeOwner.frame(ownedFrame.frame,current->calibration.resolution[0].x(),current->calibration.resolution[0].y());
  auto front=wb_front_frame(ownedFrame.frame,current->scope);
  // This snapshot/hash/copy precedes the first backend camera enqueue below.
  nativeFrontendWitness=wb2::snapshot(ownedFrame,front,current->genericContext,Json::parse(nativeCreation).at("continuity_registration"));
  ingestTyped(ownedImu.data(),ownedImu.size());
  Json points=Json::array();
  for(const auto& a:front.at("affines")){const auto& m=a.at(1);points.push_back(Json::array({a.at(0),m.at(4),m.at(5)}));}
  auto r=callOwned(Json{{"action","camera"},{"source_ns",std::to_string(ownedFrame.frame.source_ns)},{"capture_id",std::string(ownedFrame.frame.capture_id,ownedFrame.frame.capture_id_bytes)},{"source_valid",ownedFrame.frame.source_valid==1},{"observations",Json::array({points})}});
  require(r.at("status")=="accepted-camera","typed-camera-not-accepted");nativeOwner.last_frame=ownedFrame.frame.source_ns;++nativeOwner.frames;
  callOwned(Json{{"action","pump"}});wb::models()->verify();response=wb2::envelope(response,nativeFrontendWitness);
 });
}
extern "C" int32_t wb_pump(uint64_t handle,const wb_scope* scope,const wb_imu* values,size_t count,wb_reply* out){
 return boundedNative(out,[&]{nativeOwner.owner(handle);wb::need(scope,"current-scope-required");wb::models()->checkScope(*scope);wb::models()->verify();ingestTyped(values,count);callOwned(Json{{"action","pump"}});wb::models()->verify();response=wb2::envelope(response,nativeFrontendWitness);});
}
extern "C" int32_t wb_close(uint64_t handle,wb_reply* out){
 return boundedNative(out,[&]{nativeOwner.owner(handle);wb_front_close();if(!current->pending)callOwned(Json{{"action","finish"}});
  auto r=callOwned(Json{{"action","destroy"}});require(r.at("status")=="destroyed","native-destroy-not-fulfilled");
  nativeOwner.active=false;nativeOwner.closed=true;wb::models().reset();
 });
}
extern "C" int32_t wb_reject(uint64_t handle,wb_reply* out){
 return boundedNative(out,[&]{nativeOwner.owner(handle);throw std::runtime_error("invalid-JNI-batch-requires-new-process");});
}
extern "C" int32_t wb_creation(uint64_t handle,wb_reply* out){
 return boundedNative(out,[&]{nativeOwner.owner(handle);wb::need(nativeOwner.frames==0,"creation-witness-before-first-frame-only");response=nativeCreation;});
}
