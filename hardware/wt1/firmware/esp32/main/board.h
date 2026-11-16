#pragma once
/* WT-1 v0.3 pin plan (see hardware/wt1/CHANGES-v0.3.md, "Firmware must follow"). ESP32-S3 GPIO numbers. */
#define PIN_I2C_SDA     8
#define PIN_I2C_SCL     9
#define PIN_IMU_INT1    4    /* ICM-42688-P INT1, active high */
#define PIN_IMU2_INT1   14   /* LSM6DSV16X INT1 (fitted on boards 4 and 5 only; pull down when absent) */
#define PIN_MAG_DRDY    5    /* MMC5983MA INT, active high */
#define PIN_BTN_MARK    7    /* active low, 100k pull-up on the board, also deep-sleep wake */
#define PIN_LED_STATUS  38   /* LEDs active low */
#define PIN_LED_B1      39
#define PIN_LED_B2      17
#define PIN_LED_B3      18
#define PIN_I2S_SCK     10
#define PIN_I2S_WS      11
#define PIN_I2S_SD      12
#define PIN_MIC_EN_N    13   /* low = microphone powered (Q1); high or floating = off */
#define PIN_HAPTIC      40   /* high = vibration motor on (Q2), 100k pull-down on the board */
#define PIN_XTAL_32K_P  15   /* 32.768 kHz crystal: never use these two as GPIO */
#define PIN_XTAL_32K_N  16
#define PIN_VBUS_SENSE  2    /* charger PGOOD, open drain, 100k pull-up: LOW = USB power */
#define PIN_CHG_N       41   /* charger CHG behind D7, 100k pull-up: low = charging. Not an RTC pin */
#define PIN_GAUGE_ALRT  6    /* MAX17048 ALRT, open drain: low = alert. RTC pin */
#define PIN_VBAT_ADC    1    /* ADC1_CH0; 1M/1M divider NOT fitted on v0.3 (R7, R8, C5). Use the gauge */
/* Reserved for a later modem: leave as inputs with pull-downs */
#define PIN_CELL_TX     47
#define PIN_CELL_RX     48
#define PIN_CELL_EN     42
#define PIN_CELL_WAKE   21

/* I2C addresses (7-bit) on the one bus */
#define I2C_ADDR_LIGHT  0x29 /* Lite-On LTR-303ALS */
#define I2C_ADDR_MAG    0x30 /* MEMSIC MMC5983MA (v0.2 had an ST LIS2MDL at 0x1E) */
#define I2C_ADDR_GAUGE  0x36 /* Maxim MAX17048; also tells v0.3 from v0.2 */
#define I2C_ADDR_RH     0x44 /* Sensirion SHT40 */
#define I2C_ADDR_BARO   0x5C /* ST LPS22DF */
#define I2C_ADDR_IMU    0x68 /* TDK ICM-42688-P */
#define I2C_ADDR_IMU2   0x6A /* ST LSM6DSV16X, boards 4 and 5 only */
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
