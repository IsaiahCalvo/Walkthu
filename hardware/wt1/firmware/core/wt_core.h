#pragma once
#include <stdint.h>
#include <stdbool.h>
#include "wt_proto.h"
#define WT_FW_VERSION 0x0002   /* 0.2 */
void wt_core_init(void);
void wt_core_tick(void);                           /* call every 5-10 ms */
void wt_core_on_control(const uint8_t *data, int len);
void wt_core_on_connect(void);
void wt_core_on_disconnect(void);
wt_state_t wt_core_state(void);
uint8_t wt_batt_pct(uint16_t mv);
int wt_core_status_payload(uint8_t *m);   /* STATUS bytes, for a read of the STATUS characteristic */
/* counters for tests */
typedef struct { uint32_t msgs, frags, stored_msgs, dropped_msgs, marks, sensor_msgs, radio_msgs, audio_msgs; } wt_stats_t;
extern wt_stats_t wt_stats;
