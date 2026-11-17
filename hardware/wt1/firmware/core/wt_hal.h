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
/* Radio scan plans. WALK: Wi-Fi every 2.5 s, Bluetooth scan on. STILL: Wi-Fi every 10 s, Bluetooth
 * scan on. MIN (battery nearly empty): Wi-Fi every 10 s, Bluetooth scan off. */
enum { WT_SCAN_OFF = 0, WT_SCAN_WALK = 1, WT_SCAN_STILL = 2, WT_SCAN_MIN = 3 };
enum { WT_WAKE_ANY = 0, WT_WAKE_USB = 1 };   /* deep sleep ends on: button or USB power / USB power only */
/* What the hardware layer knows about its own faults. Sent to the app in STATUS. */
typedef struct { uint16_t flags, i2c_errors, imu_overflows; } wt_health_t;

uint64_t hal_time_us(void);
void hal_sensors_enable(bool on);            /* power up sensors and start their buffers */
/* Drain buffered samples. Returns count; *t0 = time of first sample, *period_us = measured spacing. */
int hal_imu_read(wt_imu_t *out, int max, uint64_t *t0, uint32_t *period_us);
int hal_mag_read(wt_mag_t *out, int max, uint64_t *t0, uint32_t *period_us);
int hal_baro_read(wt_baro_t *out, int max, uint64_t *t0, uint32_t *period_us);
void hal_radio_scan(int mode);               /* WT_SCAN_*; never joins a network */
int hal_wifi_poll(wt_radio_t *out, int max); /* -1: no new finished scan */
int hal_ble_scan_poll(wt_radio_t *out, int max);
void hal_audio_enable(bool on);
int hal_audio_read(int16_t *pcm, int max, uint64_t *t0);   /* 16 kHz mono */
bool hal_button_down(void);
void hal_led(int which, bool on);
uint16_t hal_batt_mv(void);
int hal_batt_soc(void);                      /* fuel gauge charge, 0-100 %; -1 when there is no gauge or no reading */
bool hal_charging(void);                     /* the battery is taking charge */
bool hal_usb_power(void);                    /* USB power is present (true even when the battery is full) */
bool hal_ble_connected(void);                /* link is up and encrypted */
bool hal_ble_subscribed(void);               /* the app has turned DATA notifications on; only then is DATA sent */
uint16_t hal_ble_mtu(void);
bool hal_ble_notify(int chr, const uint8_t *data, int len); /* false = radio queue full, try later */
int hal_ble_tx_room(void);                   /* notifications the radio can queue right now */
/* Raw flash for the backlog (core/wt_store.c keeps the records). addr = sector * 4096 + offset.
 * A write can only turn 1 bits into 0 bits; erase sets a whole 4096-byte sector to 0xFF. */
uint32_t hal_flash_sectors(void);            /* 0 = no backlog flash */
bool hal_flash_read(uint32_t addr, uint8_t *out, uint32_t len);
bool hal_flash_write(uint32_t addr, const uint8_t *data, uint32_t len);
bool hal_flash_erase(uint32_t sector);
/* A few bytes of memory that survive a crash or watchdog reset (not a power cut). */
int hal_keep_load(uint8_t *out, int max);    /* returns bytes read, 0 if none */
void hal_keep_save(const uint8_t *data, int len);
uint8_t hal_reset_reason(void);              /* wt_reset_t: why this boot happened */
uint32_t hal_random32(void);
void hal_health(wt_health_t *h);
void hal_deep_sleep(int wake);               /* WT_WAKE_ANY: button (IO7) or USB power. WT_WAKE_USB: USB power only */
