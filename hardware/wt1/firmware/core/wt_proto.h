/* Walkthru Tracker WT-1: Bluetooth LE protocol, version 1.
 * The same layout is decoded by packages/shared/src/tracker/protocol.ts in Walkthru.
 * All numbers are little-endian. */
#pragma once
#include <stdint.h>

#define WT_PROTO_VERSION 1

/* 128-bit UUIDs: 5754xxxx-7472-6163-6b65-722d77743101 ("WT" .. "tracker-wt1") */
#define WT_UUID_SERVICE  "57540001-7472-6163-6b65-722d77743101"
#define WT_UUID_DATA     "57540002-7472-6163-6b65-722d77743101" /* notify: sensor, radio, event, audio messages */
#define WT_UUID_CONTROL  "57540003-7472-6163-6b65-722d77743101" /* write: commands from the app; notify: replies */
#define WT_UUID_STATUS   "57540004-7472-6163-6b65-722d77743101" /* read + notify: battery and state */

/* Every notification on DATA is one fragment of a message:
 *   u16 msg_seq | u8 frag_index | u8 frag_count | payload...
 * Messages longer than (MTU - 3 - 4) bytes are split.
 * msg_seq goes up by one for every DATA message the device makes, sent or not. A gap means the
 * device lost a message (backlog full). DATA is only sent once the app has turned DATA
 * notifications on. */
#define WT_FRAG_HDR 4

/* Message header (first bytes of every reassembled message) */
typedef enum {
  WT_MSG_SENSOR = 1,
  WT_MSG_RADIO  = 2,
  WT_MSG_EVENT  = 3,
  WT_MSG_STATUS = 4,
  WT_MSG_REPLY  = 5,
  WT_MSG_AUDIO  = 6,
} wt_msg_type_t;

#define WT_MSG_HDR 12  /* u8 type | u8 version | u16 flags | u64 t_us (device clock, start of the data in this message) */
#define WT_FLAG_BACKLOG 0x0001  /* message was stored in flash while the app was away, sent late */

/* SENSOR payload (after header):
 *   u16 imu_period_us | u8 n_imu | u8 n_mag | u16 mag_period_us | u8 n_baro | u8 reserved
 *   i32 mag_t_off_us  | i32 baro_t_off_us   (signed offsets from header t_us to the first mag / baro sample)
 *   n_imu  x { i16 ax, ay, az, gx, gy, gz }        accel 4096 LSB/g (+-8 g), gyro 32.8 LSB/(deg/s) (+-1000 dps)
 *   n_mag  x { i16 mx, my, mz }                    0.15 uT/LSB (LIS2MDL 1.5 mG/LSB)
 *   n_baro x { u32 p_raw24 (Pa*4096/100), i16 t_centi_c }  pressure hPa = p/4096 */
#define WT_ACC_LSB_PER_G     4096.0f
#define WT_GYR_LSB_PER_DPS   32.8f
#define WT_MAG_UT_PER_LSB    0.15f
#define WT_BARO_LSB_PER_HPA  4096.0f

/* RADIO payload: u8 kind (1 Wi-Fi, 2 Bluetooth) | u8 count | count x { u8 addr[6], i8 rssi, u8 channel } */
enum { WT_RADIO_WIFI = 1, WT_RADIO_BLE = 2 };

/* EVENT payload: u8 code | u8 reserved | u16 reserved | u32 arg */
typedef enum {
  WT_EV_MARK = 1,        /* short press: "I am here" */
  WT_EV_START = 2,       /* tracking started (arg bit 0: 1 = from button, 0 = from app; bit 1: picked up again after a crash) */
  WT_EV_STOP = 3,        /* tracking stopped (arg: wt_stop_t) */
  WT_EV_LOW_BATTERY = 4, /* arg: percent. Sent at 15 %, again at 5 % (minimum mode), and when it stops or refuses to start */
  WT_EV_BACKLOG_DONE = 5,/* stored data all sent */
  WT_EV_BOOT = 6,        /* device started; its clock is back at 0. arg: wt_reset_t << 24 | 24-bit boot id (random per boot) */
} wt_event_t;
typedef enum { WT_STOP_APP = 0, WT_STOP_BUTTON = 1, WT_STOP_LOW_BATTERY = 2, WT_STOP_LEFT_ALONE = 3 } wt_stop_t;
typedef enum {
  WT_RESET_OTHER = 0, WT_RESET_POWER_ON = 1, WT_RESET_SOFTWARE = 2, WT_RESET_CRASH = 3,
  WT_RESET_WATCHDOG = 4, WT_RESET_BROWNOUT = 5, WT_RESET_WOKE = 6,   /* WOKE: left deep sleep */
} wt_reset_t;

/* STATUS payload: u16 batt_mv | u8 batt_pct | u8 charging | u8 state | u8 audio_on | u16 fw_version
 *                 u32 backlog_bytes | u32 flash_free_kb
 * Added in firmware 0.3, after the fields above (older apps read only the first 16 bytes):
 *                 u8 reset_reason (wt_reset_t) | u8 power (wt_power_t) | u16 health (WT_HEALTH_* bits)
 *                 u16 i2c_errors | u16 imu_overflows | u32 boot_id | u16 lost_msgs */
typedef enum { WT_STATE_IDLE = 0, WT_STATE_TRACKING = 1, WT_STATE_SLEEP_SOON = 2 } wt_state_t;
typedef enum { WT_POWER_OK = 0, WT_POWER_LOW = 1, WT_POWER_MINIMUM = 2, WT_POWER_STOPPING = 3 } wt_power_t;
#define WT_HEALTH_IMU_FAULT     0x0001  /* motion sensor missing or not taking its settings */
#define WT_HEALTH_MAG_FAULT     0x0002
#define WT_HEALTH_BARO_FAULT    0x0004
#define WT_HEALTH_STORE_FAULT   0x0008  /* backlog flash missing, or it returned errors or damaged records */
#define WT_HEALTH_ADC_UNCAL     0x0010  /* battery reading is a rough guess */
#define WT_HEALTH_USB_POWER     0x0020
#define WT_HEALTH_ACK_MODE      0x0040  /* this connection uses WT_CMD_ACK */
#define WT_HEALTH_AUDIO_LOST    0x0080  /* microphone samples were dropped at least once */

/* AUDIO payload: u16 sample_rate | u16 n_samples | i16 predictor | u8 step_index | u8 reserved | IMA ADPCM nibbles */

/* CONTROL writes: u8 opcode | args */
typedef enum {
  WT_CMD_START = 1,       /* u8 audio_on */
  WT_CMD_STOP = 2,
  WT_CMD_TIME_SYNC = 3,   /* u32 token -> REPLY { u8 opcode, u8 ok, u16 0, u32 token, u64 device_t_us } */
  WT_CMD_IDENTIFY = 4,    /* blink all lights for 3 s (pairing: "is it this one?") */
  WT_CMD_GET_STATUS = 5,
  WT_CMD_SET_AUDIO = 6,   /* u8 on */
  WT_CMD_SEND_BACKLOG = 7,
  /* Optional, firmware 0.3 and later. u16 msg_seq (may be left out).
   * The first ACK on a connection turns on acknowledged delivery until that connection ends: from
   * then on every DATA message is written to flash before it is sent, and stays there until the app
   * acknowledges it. With a msg_seq, all messages sent on this connection up to and including that
   * one are released. After a lost link (or a device reset) the messages not yet released are sent
   * again on the next connection, with the same msg_seq and the BACKLOG flag set, so the app must
   * drop a message it already has (same msg_seq, type and t_us).
   * An app that never sends ACK gets the version 1 behaviour: a stored message is forgotten as soon
   * as it has been handed to a link whose DATA notifications are on. There is no reply. */
  WT_CMD_ACK = 8,
} wt_cmd_t;
