/* Sensor drivers: TDK ICM-42688-P (motion, its own FIFO), ST LIS2MDL (magnet, data-ready pin),
 * ST LPS22DF (pressure, its own FIFO). Register values from the makers' datasheets. */
#include <string.h>
#include "board.h"
#include "wt_hal.h"
#include "wt_proto.h"
#include "driver/gpio.h"
#include "esp_log.h"
#include "esp_rom_sys.h"
#include "freertos/FreeRTOS.h"
#include "freertos/task.h"
#include "freertos/semphr.h"

static const char *TAG = "sens";
static i2c_master_dev_handle_t imu, mag, baro;
static SemaphoreHandle_t mag_sem, lock;
static volatile bool on;
volatile uint16_t g_i2c_errors, g_imu_overflows, g_sensor_faults;

static void i2c_err(void) { if (g_i2c_errors < 0xFFFF) g_i2c_errors++; }
static esp_err_t wr(i2c_master_dev_handle_t d, uint8_t reg, uint8_t v) {
  uint8_t b[2] = {reg, v};
  esp_err_t e = i2c_master_transmit(d, b, 2, 20);
  if (e != ESP_OK) i2c_err();
  return e;
}
static esp_err_t rd(i2c_master_dev_handle_t d, uint8_t reg, uint8_t *o, size_t n) {
  esp_err_t e = i2c_master_transmit_receive(d, &reg, 1, o, n, 20);
  if (e != ESP_OK) i2c_err();
  return e;
}
/* Write a setting and read it back. A sensor still in reset ignores writes without any error. */
static bool wr_chk(i2c_master_dev_handle_t d, uint8_t reg, uint8_t v) {
  uint8_t r = 0;
  esp_err_t e = wr(d, reg, v);
  if (e == ESP_OK) e = rd(d, reg, &r, 1);
  if (e == ESP_OK && r != v) e = ESP_ERR_INVALID_RESPONSE;
  if (e != ESP_OK) ESP_LOGE(TAG, "reg 0x%02x: wrote 0x%02x, read 0x%02x (%s)", reg, v, r, esp_err_to_name(e));
  return e == ESP_OK;
}
/* Never wait forever for the bus: a stuck task would otherwise freeze the main loop. */
static bool take(void) {
  if (xSemaphoreTake(lock, pdMS_TO_TICKS(100)) == pdTRUE) return true;
  i2c_err(); return false;
}
static void delay_ms(uint32_t ms) { TickType_t t = pdMS_TO_TICKS(ms); vTaskDelay(t ? t : 1); }
static i2c_master_dev_handle_t add(uint8_t addr) {
  /* 400 kHz: the LIS2MDL is only specified for standard and fast mode, and the 4.7k pull-ups are too weak for 1 MHz. */
  i2c_device_config_t c = { .dev_addr_length = I2C_ADDR_BIT_LEN_7, .device_address = addr, .scl_speed_hz = 400000 };
  i2c_master_dev_handle_t h; ESP_ERROR_CHECK(i2c_master_bus_add_device(g_i2c, &c, &h)); return h;
}
static void fault(uint16_t bit, bool bad) { if (bad) g_sensor_faults |= bit; else g_sensor_faults &= (uint16_t)~bit; }

/* ---- ICM-42688-P @0x68 ---- */
#define ICM_DEVICE_CONFIG 0x11
#define ICM_INT_CONFIG    0x14
#define ICM_FIFO_CONFIG   0x16
#define ICM_FIFO_COUNTH   0x2E
#define ICM_FIFO_DATA     0x30
#define ICM_SIGNAL_RESET  0x4B
#define ICM_PWR_MGMT0     0x4E
#define ICM_GYRO_CONFIG0  0x4F
#define ICM_ACCEL_CONFIG0 0x50
#define ICM_FIFO_CONFIG1  0x5F
#define ICM_WHO_AM_I      0x75
#define ICM_FIFO_BYTES    2048
#define ICM_PKT           16
static bool imu_start(bool en) {
  if (!en) return wr(imu, ICM_PWR_MGMT0, 0x00) == ESP_OK;
  wr(imu, ICM_DEVICE_CONFIG, 0x01);          /* soft reset (bit clears itself, so no read-back) */
  esp_rom_delay_us(1500);                    /* datasheet: wait 1 ms after soft reset. A busy wait: it must not depend on the tick rate */
  bool ok = wr_chk(imu, ICM_INT_CONFIG, 0x03)       /* INT1 push-pull, active high */
         && wr_chk(imu, ICM_GYRO_CONFIG0, 0x27)     /* +-1000 dps, 200 Hz */
         && wr_chk(imu, ICM_ACCEL_CONFIG0, 0x27)    /* +-8 g, 200 Hz */
         && wr_chk(imu, ICM_FIFO_CONFIG1, 0x0F)     /* accel + gyro + temp + timestamp: 16-byte packets */
         && wr_chk(imu, ICM_FIFO_CONFIG, 0x40);     /* stream mode */
  wr(imu, ICM_SIGNAL_RESET, 0x02);           /* flush FIFO (bit clears itself) */
  /* Power on last: the datasheet forbids register writes for 200 us after this one, and the gyro needs 45 ms to start. */
  ok = ok && wr_chk(imu, ICM_PWR_MGMT0, 0x0F);      /* gyro + accel low-noise mode */
  delay_ms(50);
  return ok;
}
/* Sample times come from our own clock (the one the app's time sync measures), not from the
 * sensor's packet timestamps: those count the sensor's own oscillator. The spacing is measured
 * over 5 s stretches, and each batch is tied to the moment the FIFO count was read. */
static uint64_t imu_next_t, imu_ref_t; static uint32_t imu_period = 5000, imu_ref_n; static bool imu_have_t;
int hal_imu_read(wt_imu_t *out, int max, uint64_t *t0, uint32_t *period_us) {
  static uint8_t buf[64 * ICM_PKT];
  uint8_t c[2];
  if (max > 64) max = 64;
  if (!on || !take()) return 0;
  if (rd(imu, ICM_FIFO_COUNTH, c, 2) != ESP_OK) { xSemaphoreGive(lock); return 0; }
  uint64_t now = hal_time_us();
  int bytes = (c[0] << 8) | c[1], total = bytes / ICM_PKT, n = total < max ? total : max;
  /* A failed read must not fall through: buf would still hold the previous batch. */
  if (n > 0 && rd(imu, ICM_FIFO_DATA, buf, (size_t)n * ICM_PKT) != ESP_OK) { xSemaphoreGive(lock); imu_have_t = false; return 0; }
  xSemaphoreGive(lock);
  if (bytes >= ICM_FIFO_BYTES - ICM_PKT) {   /* FIFO was full: the oldest samples are gone, start a new timeline */
    if (g_imu_overflows < 0xFFFF) g_imu_overflows++;
    imu_have_t = false;
  }
  int k = 0;
  for (int i = 0; i < n; i++) {
    const uint8_t *p = buf + i * ICM_PKT;
    /* header: bit 7 = FIFO empty, bits 6 and 5 = accel and gyro present, bits 3:2 = 10 when the packet has its ODR timestamp */
    bool good = !(p[0] & 0x80) && (p[0] & 0x60) == 0x60 && (p[0] & 0x0C) == 0x08;
    wt_imu_t s = { (int16_t)(p[1] << 8 | p[2]), (int16_t)(p[3] << 8 | p[4]), (int16_t)(p[5] << 8 | p[6]),
                   (int16_t)(p[7] << 8 | p[8]), (int16_t)(p[9] << 8 | p[10]), (int16_t)(p[11] << 8 | p[12]) };
    if (good && (s.ax == INT16_MIN || s.gx == INT16_MIN)) good = false;   /* -32768 = "no data yet" while the sensor starts */
    if (!good) { k = 0; imu_have_t = false; continue; }                     /* keep only the unbroken run at the end */
    out[k++] = s;
  }
  if (k == 0) return 0;
  /* The newest sample in the FIFO is on average half a period old. Packets we did not read are newer than ours. */
  uint64_t t_last = now - imu_period / 2 - (uint64_t)(total - n) * imu_period;
  if (imu_have_t) {
    uint64_t pred = imu_next_t + (uint64_t)(k - 1) * imu_period;
    int64_t err = (int64_t)(t_last - pred);
    if (err > -15000 && err < 15000) t_last = pred + err / 8;   /* same timeline: follow it smoothly, no tick jitter */
    else imu_have_t = false;
  }
  if (!imu_have_t) { imu_ref_t = t_last; imu_ref_n = 0; imu_have_t = true; }
  else {
    imu_ref_n += (uint32_t)k;
    if (imu_ref_n >= 1000) {                 /* 5 s of samples: measure the real spacing */
      uint32_t p = (uint32_t)((t_last - imu_ref_t) / imu_ref_n);
      if (p > 4600 && p < 5400) imu_period = p;
      imu_ref_t = t_last; imu_ref_n = 0;
    }
  }
  *period_us = imu_period;
  *t0 = t_last - (uint64_t)(k - 1) * imu_period;
  imu_next_t = t_last + imu_period;
  return k;
}

/* ---- LIS2MDL @0x1E: no FIFO, so a task reads on data-ready into a ring ---- */
#define MAG_RING 64
static wt_mag_t mag_ring[MAG_RING]; static uint64_t mag_t[MAG_RING]; static volatile int mag_w, mag_r;
static void IRAM_ATTR mag_isr(void *a) { BaseType_t w = pdFALSE; xSemaphoreGiveFromISR(mag_sem, &w); if (w) portYIELD_FROM_ISR(); }
static void mag_task(void *a) {
  for (;;) {
    /* The data-ready edge is missed while the chip is in light sleep, so also look every 12 ms.
     * STATUS_REG says whether there is a new sample, so one is never taken twice. */
    xSemaphoreTake(mag_sem, pdMS_TO_TICKS(12));
    if (!on) { delay_ms(20); continue; }
    uint64_t t = hal_time_us(); uint8_t b[7];
    if (!take()) continue;
    esp_err_t e = rd(mag, 0x67, b, 7);                  /* STATUS_REG, then OUTX_L..OUTZ_H */
    xSemaphoreGive(lock);
    if (e != ESP_OK || !(b[0] & 0x08)) continue;        /* Zyxda: new X, Y and Z */
    int nx = (mag_w + 1) % MAG_RING; if (nx == mag_r) continue;   /* full: drop newest */
    mag_ring[mag_w].x = (int16_t)(b[2] << 8 | b[1]); mag_ring[mag_w].y = (int16_t)(b[4] << 8 | b[3]); mag_ring[mag_w].z = (int16_t)(b[6] << 8 | b[5]);
    mag_t[mag_w] = t; mag_w = nx;
  }
}
int hal_mag_read(wt_mag_t *out, int max, uint64_t *t0, uint32_t *period_us) {
  int k = 0; uint64_t first = 0, last = 0;
  while (mag_r != mag_w && k < max) { if (!k) first = mag_t[mag_r]; last = mag_t[mag_r]; out[k++] = mag_ring[mag_r]; mag_r = (mag_r + 1) % MAG_RING; }
  *t0 = first; *period_us = k > 1 ? (uint32_t)((last - first) / (k - 1)) : 10000;
  if (*period_us > 0xFFFF) *period_us = 0xFFFF;         /* the message field is 16 bits */
  return k;
}
static bool mag_start(bool en) {
  if (!en) return wr(mag, 0x60, 0x03) == ESP_OK;   /* idle */
  return wr_chk(mag, 0x60, 0x8C)    /* CFG_REG_A: temp compensation, 100 Hz, continuous */
      && wr_chk(mag, 0x61, 0x03)    /* CFG_REG_B: offset cancellation, low-pass */
      && wr_chk(mag, 0x62, 0x11);   /* CFG_REG_C: block data update, DRDY on pin */
}

/* ---- LPS22DF @0x5C ---- */
static int16_t baro_tc;
static bool baro_start(bool en) {
  if (!en) return wr(baro, 0x10, 0x00) == ESP_OK;
  wr(baro, 0x11, 0x04);                                 /* CTRL_REG2 SWRESET; the bit clears itself when done */
  bool up = false;
  for (int i = 0; i < 50 && !up; i++) { uint8_t c2 = 0xFF; esp_rom_delay_us(100); up = rd(baro, 0x11, &c2, 1) == ESP_OK && !(c2 & 0x04); }
  bool ok = up && wr_chk(baro, 0x11, 0x08);             /* block data update */
  wr(baro, 0x14, 0x00);                                 /* FIFO bypass (empties it), then continuous */
  return ok && wr_chk(baro, 0x14, 0x02)
            && wr_chk(baro, 0x10, (0x4 << 3) | 0x3);    /* 25 Hz, 32-sample averaging (low noise) */
}
static uint64_t baro_next_t;
int hal_baro_read(wt_baro_t *out, int max, uint64_t *t0, uint32_t *period_us) {
  uint8_t lvl, b[3], t[2];
  *period_us = 40000;
  if (!on || !take()) return 0;
  if (rd(baro, 0x25, &lvl, 1) != ESP_OK) { xSemaphoreGive(lock); return 0; }
  uint64_t now = hal_time_us();
  int n = 0, want = lvl < max ? lvl : max;
  for (; n < want; n++) {
    if (rd(baro, 0x78, b, 3) != ESP_OK) break;          /* stop at a failed read: no stale bytes */
    out[n].p_raw = b[0] | b[1] << 8 | (uint32_t)b[2] << 16;
  }
  if (n && rd(baro, 0x2B, t, 2) == ESP_OK) baro_tc = (int16_t)(t[1] << 8 | t[0]);
  xSemaphoreGive(lock);
  if (n == 0) return 0;
  for (int i = 0; i < n; i++) out[i].t_centi = baro_tc;
  /* samples still in the FIFO are newer than the ones just read */
  uint64_t est = now - 20000 - (uint64_t)(lvl - 1) * 40000;
  *t0 = (baro_next_t && est + 30000 > baro_next_t && est < baro_next_t + 30000) ? baro_next_t : est;
  baro_next_t = *t0 + (uint64_t)n * 40000;
  return n;
}

void hal_sensors_enable(bool en) {
  if (!take()) { if (en) g_sensor_faults |= WT_HEALTH_IMU_FAULT | WT_HEALTH_MAG_FAULT | WT_HEALTH_BARO_FAULT; return; }
  on = false; imu_have_t = false; imu_period = 5000; baro_next_t = 0; mag_r = mag_w;
  bool i = imu_start(en), m = mag_start(en), b = baro_start(en);
  if (en) { fault(WT_HEALTH_IMU_FAULT, !i); fault(WT_HEALTH_MAG_FAULT, !m); fault(WT_HEALTH_BARO_FAULT, !b); }
  on = en;
  xSemaphoreGive(lock);
}

void sensors_init(void) {
  lock = xSemaphoreCreateMutex(); mag_sem = xSemaphoreCreateBinary();
  /* The magnet driver below is still the v0.2 LIS2MDL one, so it stays on 0x1E. A v0.3 board has an MMC5983MA at
   * I2C_ADDR_MAG and reports a magnet fault until that driver is written. */
  imu = add(I2C_ADDR_IMU); mag = add(0x1E); baro = add(I2C_ADDR_BARO);
  uint8_t id = 0;
  if (rd(imu, ICM_WHO_AM_I, &id, 1) != ESP_OK || id != 0x47) { g_sensor_faults |= WT_HEALTH_IMU_FAULT; ESP_LOGE(TAG, "ICM-42688-P missing (0x%02x)", id); }
  id = 0;
  if (rd(mag, 0x4F, &id, 1) != ESP_OK || id != 0x40) { g_sensor_faults |= WT_HEALTH_MAG_FAULT; ESP_LOGE(TAG, "LIS2MDL missing (0x%02x)", id); }
  id = 0;
  if (rd(baro, 0x0F, &id, 1) != ESP_OK || id != 0xB4) { g_sensor_faults |= WT_HEALTH_BARO_FAULT; ESP_LOGE(TAG, "LPS22DF missing (0x%02x)", id); }
  gpio_config_t g = { .pin_bit_mask = 1ULL << PIN_MAG_DRDY, .mode = GPIO_MODE_INPUT, .intr_type = GPIO_INTR_POSEDGE };
  gpio_config(&g); gpio_install_isr_service(0); gpio_isr_handler_add(PIN_MAG_DRDY, mag_isr, NULL);
  xTaskCreate(mag_task, "mag", 3072, NULL, 7, NULL);
  imu_start(false); mag_start(false); baro_start(false);
}
