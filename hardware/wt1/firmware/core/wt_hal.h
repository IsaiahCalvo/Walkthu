/* Hardware layer. esp32/ implements it on the real board, sim/ implements it on a computer
 * so the same core code can be run against a simulated walk. */
#pragma once
#include <stdint.h>
#include <stdbool.h>

typedef struct { int16_t ax, ay, az, gx, gy, gz; } wt_imu_t;
typedef struct { int16_t x, y, z; } wt_mag_t;
typedef struct { uint32_t p_raw; int16_t t_centi; } wt_baro_t;
typedef struct { uint8_t addr[6]; int8_t rssi; uint8_t ch; } wt_radio_t;

enum { WT_LED_STATUS = 0, WT_LED_B1 = 1, WT_LED_B2 = 2, WT_LED_B3 = 3 };
enum { WT_CHR_DATA = 0, WT_CHR_CONTROL = 1, WT_CHR_STATUS = 2 };

uint64_t hal_time_us(void);
void hal_sensors_enable(bool on);            /* power up sensors and start their buffers */
/* Drain buffered samples. Returns count; *t0 = time of first sample, *period_us = measured spacing. */
int hal_imu_read(wt_imu_t *out, int max, uint64_t *t0, uint32_t *period_us);
int hal_mag_read(wt_mag_t *out, int max, uint64_t *t0, uint32_t *period_us);
int hal_baro_read(wt_baro_t *out, int max, uint64_t *t0, uint32_t *period_us);
void hal_radio_scan_enable(bool on);         /* passive Wi-Fi scans every ~2.5 s, BLE scan between */
int hal_wifi_poll(wt_radio_t *out, int max); /* -1: no new finished scan */
int hal_ble_scan_poll(wt_radio_t *out, int max);
void hal_audio_enable(bool on);
int hal_audio_read(int16_t *pcm, int max, uint64_t *t0);   /* 16 kHz mono */
bool hal_button_down(void);
void hal_led(int which, bool on);
uint16_t hal_batt_mv(void);
bool hal_charging(void);
bool hal_ble_connected(void);
uint16_t hal_ble_mtu(void);
bool hal_ble_notify(int chr, const uint8_t *data, int len); /* false = radio queue full, try later */
int hal_ble_tx_room(void);                   /* notifications the radio can queue right now */
/* Flash backlog (a byte FIFO). */
bool hal_store_push(const uint8_t *data, int len);
int hal_store_peek(uint8_t *out, int max);
void hal_store_drop(int len);
uint32_t hal_store_used(void);
uint32_t hal_store_free(void);
void hal_deep_sleep(void);                   /* wakes on button (IO7) or USB power */
