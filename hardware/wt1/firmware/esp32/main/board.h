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
void board_init(void);
void sensors_init(void);
void radio_init(void);
void ble_init(void);
void store_init(void);
