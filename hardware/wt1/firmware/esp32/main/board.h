#pragma once
/* WT-1 v0.2 pin plan (see hardware README) */
#define PIN_I2C_SDA     8
#define PIN_I2C_SCL     9
#define PIN_IMU_INT1    4
#define PIN_MAG_DRDY    5
#define PIN_BTN_MARK    7    /* active low, also deep-sleep wake */
#define PIN_LED_STATUS  15   /* LEDs active low */
#define PIN_LED_B1      16
#define PIN_LED_B2      17
#define PIN_LED_B3      18
#define PIN_I2S_SCK     10
#define PIN_I2S_WS      11
#define PIN_I2S_SD      12
#define PIN_VBUS_SENSE  2    /* 10k/15k divider: high = USB power */
#define PIN_VBAT_ADC    1    /* ADC1_CH0, 1M/1M divider */
#include <stdint.h>
#include <stdbool.h>
#include "driver/i2c_master.h"
extern i2c_master_bus_handle_t g_i2c;
/* Fault counters and WT_HEALTH_* sensor bits, reported to the app in STATUS (see hal_health). */
extern volatile uint16_t g_i2c_errors, g_imu_overflows, g_sensor_faults;
void board_init(void);
void sensors_init(void);
void radio_init(void);
void ble_init(void);
void store_init(void);
void ble_scan_enable(bool on);
/* CONTROL writes travel from the Bluetooth task to the main loop in this shape. */
typedef struct { uint8_t len; uint8_t d[63]; } ctrl_msg_t;
