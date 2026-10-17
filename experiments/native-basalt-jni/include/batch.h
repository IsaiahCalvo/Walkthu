// SPDX-License-Identifier: MIT
#pragma once
#include <stddef.h>
#include <stdint.h>
#ifdef __cplusplus
extern "C" {
#endif
#define WB_BATCH_ABI 1u
#define WB_MAX_IMU 128u
#define WB_MAX_GRAY 76800u
#define WB_MAX_REPLY 1048576u
// Paired derived-grid records, NOT falsely relabelled raw asynchronous sensors.
typedef struct { int64_t source_ns; double accel[3]; double gyro[3]; } wb_imu;
typedef struct {
  const char* source_clock; size_t source_clock_bytes;
  const char* clock_epoch; size_t clock_epoch_bytes;
  const char* frame_epoch; size_t frame_epoch_bytes;
} wb_scope;
typedef struct {
  uint32_t abi; uint32_t width, height, row_stride;
  int64_t source_ns; uint64_t ordinal;
  const uint8_t* gray; size_t gray_capacity;
  const char* capture_id; size_t capture_id_bytes;
  uint32_t source_valid;
  wb_scope scope;
} wb_frame;
// Returned bytes are owned by the calling thread until its next ABI response or
// thread exit. Other threads cannot invalidate them, even on failed calls. Copy on
// the same serial worker. No C++ exception may cross this boundary.
typedef struct { const char* bytes; size_t length; int32_t code; } wb_reply;
int32_t wb_create(const char* private_parent, const uint8_t* calibration, size_t calibration_bytes,
                  const uint8_t* config, size_t config_bytes, const char* metadata, size_t metadata_bytes,
                  uint64_t* handle, wb_reply* reply);
int32_t wb_submit(uint64_t handle, const wb_frame* frame, const wb_imu* imu, size_t imu_count, wb_reply* reply);
int32_t wb_pump(uint64_t handle, const wb_scope* scope, const wb_imu* imu, size_t imu_count, wb_reply* reply);
int32_t wb_close(uint64_t handle, wb_reply* reply);
int32_t wb_creation(uint64_t handle, wb_reply* reply);
// Private JNI codec failures poison the owner; this is not a release/reset API.
int32_t wb_reject(uint64_t handle, wb_reply* reply);
#ifdef __cplusplus
}
#endif
