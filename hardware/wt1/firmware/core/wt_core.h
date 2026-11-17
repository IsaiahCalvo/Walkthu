#pragma once
#include <stdint.h>
#include <stdbool.h>
#include "wt_proto.h"
#define WT_FW_VERSION 0x0003   /* 0.3 */
void wt_core_init(void);
void wt_core_tick(void);                           /* call every 5-10 ms */
void wt_core_on_control(const uint8_t *data, int len);
void wt_core_on_connect(void);
void wt_core_on_disconnect(void);
wt_state_t wt_core_state(void);
uint8_t wt_batt_pct(uint16_t mv);
#define WT_STATUS_MAX 48
int wt_core_status_payload(uint8_t *m);   /* STATUS bytes (up to WT_STATUS_MAX), for a read of the STATUS characteristic */
uint16_t wt_core_batt_mv(void);           /* last filtered battery reading, safe to read from any task */
uint8_t wt_core_batt_pct(void);           /* battery percent as the device shows it (gauge first), any task */
/* counters for tests */
typedef struct { uint32_t msgs, frags, stored_msgs, dropped_msgs, marks, sensor_msgs, radio_msgs, audio_msgs; } wt_stats_t;
extern wt_stats_t wt_stats;
