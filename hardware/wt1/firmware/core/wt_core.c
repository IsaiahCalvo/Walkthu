/* WT-1 device logic: buttons, lights, tracking start/stop, packing sensor data into messages,
 * splitting messages to the Bluetooth packet size, and keeping data in flash while the app is away.
 * No hardware calls except through wt_hal.h. */
#include <string.h>
#include "wt_core.h"
#include "wt_hal.h"
#include "wt_adpcm.h"

#define FRAME_US        100000u     /* one sensor message every 100 ms */
#define STATUS_US       5000000u
#define IDLE_SLEEP_US   (10u * 60u * 1000000u)   /* 10 min idle and not connected -> deep sleep */
#define LONG_PRESS_US   1500000u
#define DEBOUNCE_US     20000u
#define BAR_SHOW_US     3000000u
#define IDENTIFY_US     3000000u
#define MAX_MSG         1024
#define LOW_BATT_PCT    10

wt_stats_t wt_stats;
static struct {
  wt_state_t state;
  bool audio_on, connected, low_batt_sent, start_from_button, backlog_from_drop;
  uint16_t msg_seq;
  uint64_t next_frame, next_audio, next_status, last_activity, bar_until, identify_until;
  /* button */
  bool btn_raw, btn_stable, long_fired; uint64_t btn_change, btn_down_at;
  /* audio */
  wt_adpcm_t adpcm;
  uint16_t batt_mv; bool charging;
} S;

/* ---------- helpers ---------- */
static uint8_t *put16(uint8_t *p, uint16_t v) { p[0] = v; p[1] = v >> 8; return p + 2; }
static uint8_t *put32(uint8_t *p, uint32_t v) { for (int i = 0; i < 4; i++) p[i] = v >> (8 * i); return p + 4; }
static uint8_t *put64(uint8_t *p, uint64_t v) { for (int i = 0; i < 8; i++) p[i] = v >> (8 * i); return p + 8; }
static uint8_t *hdr(uint8_t *p, uint8_t type, uint16_t flags, uint64_t t) {
  *p++ = type; *p++ = WT_PROTO_VERSION; p = put16(p, flags); return put64(p, t);
}

uint8_t wt_batt_pct(uint16_t mv) {
  /* Li-Po resting curve (mV at 100,90,...,0 %) */
  static const uint16_t c[11] = {4180, 4060, 3980, 3920, 3870, 3820, 3790, 3770, 3740, 3680, 3400};
  if (mv >= c[0]) return 100;
  if (mv <= c[10]) return 0;
  for (int i = 0; i < 10; i++)
    if (mv >= c[i + 1]) return (uint8_t)(100 - 10 * i - (10 * (c[i] - mv)) / (c[i] - c[i + 1]));
  return 0;
}

/* Fragment one message onto the DATA characteristic. Returns false if the radio queue filled. */
static bool send_frags(const uint8_t *msg, int len) {
  int room = hal_ble_mtu() - 3 - WT_FRAG_HDR;
  if (room < 16) room = 16;
  int count = (len + room - 1) / room;
  if (hal_ble_tx_room() < count) return false;   /* whole message or nothing, so fragments never split */
  uint8_t pkt[260];
  uint16_t seq = S.msg_seq;
  for (int i = 0; i < count; i++) {
    int n = len - i * room; if (n > room) n = room;
    put16(pkt, seq); pkt[2] = i; pkt[3] = count;
    memcpy(pkt + WT_FRAG_HDR, msg + i * room, n);
    if (!hal_ble_notify(WT_CHR_DATA, pkt, n + WT_FRAG_HDR)) return false;  /* rare: caller stores it */
    wt_stats.frags++;
  }
  S.msg_seq++;
  return true;
}

static void store_msg(uint8_t *msg, int len) {
  if (!S.connected) S.backlog_from_drop = true;
  msg[2] |= WT_FLAG_BACKLOG;   /* flags low byte */
  uint8_t l[2]; put16(l, len);
  if (hal_store_free() < (uint32_t)len + 2) { wt_stats.dropped_msgs++; return; }
  hal_store_push(l, 2); hal_store_push(msg, len);
  wt_stats.stored_msgs++;
}

/* Send now if the app is listening and nothing older is waiting, else keep it in flash (in order). */
static void emit(uint8_t *msg, int len) {
  wt_stats.msgs++;
  if (S.connected && hal_store_used() == 0 && send_frags(msg, len)) return;
  store_msg(msg, len);
}

static void drain_backlog(void) {
  if (!S.connected) return;
  uint8_t buf[MAX_MSG + 2];
  for (int k = 0; k < 8 && hal_store_used() > 0; k++) {     /* a few per tick so live data keeps flowing */
    if (hal_store_peek(buf, 2) < 2) return;
    int len = buf[0] | (buf[1] << 8);
    if (hal_store_peek(buf, len + 2) < len + 2) return;
    if (!send_frags(buf + 2, len)) return;
    hal_store_drop(len + 2);
    if (hal_store_used() == 0 && S.backlog_from_drop) {
      S.backlog_from_drop = false;
      uint8_t m[WT_MSG_HDR + 8], *p = hdr(m, WT_MSG_EVENT, 0, hal_time_us());
      *p++ = WT_EV_BACKLOG_DONE; *p++ = 0; p = put16(p, 0); p = put32(p, 0);
      send_frags(m, p - m);
    }
  }
}

static void event(uint8_t code, uint32_t arg) {
  uint8_t m[WT_MSG_HDR + 8], *p = hdr(m, WT_MSG_EVENT, 0, hal_time_us());
  *p++ = code; *p++ = 0; p = put16(p, 0); p = put32(p, arg);
  emit(m, p - m);
}

int wt_core_status_payload(uint8_t *m) {
  uint8_t *p = hdr(m, WT_MSG_STATUS, 0, hal_time_us());
  p = put16(p, S.batt_mv); *p++ = wt_batt_pct(S.batt_mv); *p++ = S.charging;
  *p++ = S.state; *p++ = S.audio_on; p = put16(p, WT_FW_VERSION);
  p = put32(p, hal_store_used()); p = put32(p, hal_store_free() / 1024);
  return p - m;
}
static void send_status(void) {
  uint8_t m[40]; int n = wt_core_status_payload(m);
  if (S.connected) hal_ble_notify(WT_CHR_STATUS, m, n);
}

/* ---------- tracking ---------- */
static void pack_sensors(void);
static void start_tracking(bool from_button) {
  if (S.state == WT_STATE_TRACKING) return;
  S.state = WT_STATE_TRACKING; S.start_from_button = from_button;
  hal_sensors_enable(true); hal_radio_scan_enable(true); hal_audio_enable(S.audio_on);
  S.adpcm.pred = 0; S.adpcm.index = 0;
  S.next_frame = hal_time_us() + FRAME_US;
  event(WT_EV_START, from_button);
  send_status();
}
static void stop_tracking(bool from_button) {
  if (S.state != WT_STATE_TRACKING) return;
  /* flush what is buffered before powering down */
  pack_sensors();
  S.state = WT_STATE_IDLE;
  hal_sensors_enable(false); hal_radio_scan_enable(false); hal_audio_enable(false);
  event(WT_EV_STOP, from_button);
  send_status();
}

static void pack_sensors(void) {
  static wt_imu_t imu[64]; static wt_mag_t mag[32]; static wt_baro_t baro[8];
  uint64_t ti = 0, tm = 0, tb = 0; uint32_t pi = 5000, pm = 10000, pb = 40000;
  int ni = hal_imu_read(imu, 64, &ti, &pi), nm = hal_mag_read(mag, 32, &tm, &pm), nb = hal_baro_read(baro, 8, &tb, &pb);
  if (ni + nm + nb == 0) return;
  uint64_t t0 = ni ? ti : nm ? tm : tb;          /* header time = first IMU sample */
  uint8_t m[MAX_MSG], *p = hdr(m, WT_MSG_SENSOR, 0, t0);
  p = put16(p, pi); *p++ = ni; *p++ = nm; p = put16(p, pm); *p++ = nb; *p++ = 0;
  p = put32(p, (uint32_t)(int32_t)(nm ? (int64_t)tm - (int64_t)t0 : 0));   /* signed offsets */
  p = put32(p, (uint32_t)(int32_t)(nb ? (int64_t)tb - (int64_t)t0 : 0));
  for (int i = 0; i < ni; i++) { p = put16(p, imu[i].ax); p = put16(p, imu[i].ay); p = put16(p, imu[i].az);
                                 p = put16(p, imu[i].gx); p = put16(p, imu[i].gy); p = put16(p, imu[i].gz); }
  for (int i = 0; i < nm; i++) { p = put16(p, mag[i].x); p = put16(p, mag[i].y); p = put16(p, mag[i].z); }
  for (int i = 0; i < nb; i++) { p = put32(p, baro[i].p_raw); p = put16(p, baro[i].t_centi); }
  wt_stats.sensor_msgs++;
  emit(m, p - m);
}

static void pack_radio(int kind, wt_radio_t *r, int n) {
  while (n > 0) {
    int k = n > 60 ? 60 : n;
    uint8_t m[WT_MSG_HDR + 2 + 60 * 8], *p = hdr(m, WT_MSG_RADIO, 0, hal_time_us());
    *p++ = kind; *p++ = k;
    for (int i = 0; i < k; i++) { memcpy(p, r[i].addr, 6); p[6] = (uint8_t)r[i].rssi; p[7] = r[i].ch; p += 8; }
    wt_stats.radio_msgs++;
    emit(m, p - m); r += k; n -= k;
  }
}

static void pack_audio(void) {
  static int16_t pcm[1600]; uint64_t t0;
  int n = hal_audio_read(pcm, 1600, &t0) & ~1;
  if (n <= 0) return;
  for (int off = 0; off < n; off += 1024) {      /* 1024 samples = 64 ms -> 512 bytes */
    int k = n - off > 1024 ? 1024 : n - off;
    uint8_t m[WT_MSG_HDR + 8 + 512], *p = hdr(m, WT_MSG_AUDIO, 0, t0 + (uint64_t)off * 1000000 / 16000);
    p = put16(p, 16000); p = put16(p, k); p = put16(p, (uint16_t)S.adpcm.pred); *p++ = S.adpcm.index; *p++ = 0;
    wt_adpcm_encode(&S.adpcm, pcm + off, k, p); p += k / 2;
    wt_stats.audio_msgs++;
    emit(m, p - m);
  }
}

/* ---------- lights ---------- */
static void lights(uint64_t now) {
  bool st = false, b[3] = {false, false, false};
  uint8_t pct = wt_batt_pct(S.batt_mv);
  bool blink = (now / 250000) & 1;
  if (now < S.identify_until) { st = b[0] = b[1] = b[2] = blink; }
  else if (now < S.bar_until || S.charging) {
    int lit = pct > 66 ? 3 : pct > 33 ? 2 : pct > LOW_BATT_PCT ? 1 : 0;
    for (int i = 0; i < 3; i++) b[i] = i < lit;
    if (S.charging && lit < 3) b[lit] = blink;          /* next segment pulses while charging */
    if (lit == 0) b[0] = blink;
  }
  if (S.state == WT_STATE_TRACKING) st = st || (now % 2000000) < 60000;   /* short wink every 2 s */
  else if (!S.connected) st = st || (now % 4000000) < 30000;
  if (S.btn_stable && now - S.btn_down_at > 300000 && !S.long_fired) {    /* holding: bar fills toward start/stop */
    int f = (int)((now - S.btn_down_at - 300000) * 3 / (LONG_PRESS_US - 300000));
    for (int i = 0; i < 3; i++) b[i] = i < f + 1;
  }
  hal_led(WT_LED_STATUS, st); hal_led(WT_LED_B1, b[0]); hal_led(WT_LED_B2, b[1]); hal_led(WT_LED_B3, b[2]);
}

/* ---------- button: short = "I am here" (or show battery when idle), hold 1.5 s = start/stop ---------- */
static void button(uint64_t now) {
  bool raw = hal_button_down();
  if (raw != S.btn_raw) { S.btn_raw = raw; S.btn_change = now; }
  if (now - S.btn_change < DEBOUNCE_US || raw == S.btn_stable) {
    if (S.btn_stable && !S.long_fired && now - S.btn_down_at >= LONG_PRESS_US) {
      S.long_fired = true; S.last_activity = now;
      if (S.state == WT_STATE_TRACKING) stop_tracking(true); else start_tracking(true);
      S.bar_until = now + BAR_SHOW_US;
    }
    return;
  }
  S.btn_stable = raw; S.last_activity = now;
  if (raw) { S.btn_down_at = now; S.long_fired = false; return; }
  if (!S.long_fired) {
    S.bar_until = now + BAR_SHOW_US;
    if (S.state == WT_STATE_TRACKING) { event(WT_EV_MARK, 0); wt_stats.marks++; }
  }
}

/* ---------- public ---------- */
void wt_core_init(void) {
  memset(&S, 0, sizeof S); memset(&wt_stats, 0, sizeof wt_stats);
  uint64_t now = hal_time_us();
  S.last_activity = now; S.next_status = now; S.bar_until = now + BAR_SHOW_US;
  S.batt_mv = hal_batt_mv(); S.charging = hal_charging();
  hal_sensors_enable(false); hal_radio_scan_enable(false); hal_audio_enable(false);
}

void wt_core_on_connect(void) { S.connected = true; S.last_activity = hal_time_us(); send_status(); }
void wt_core_on_disconnect(void) { S.connected = false; S.last_activity = hal_time_us(); }
wt_state_t wt_core_state(void) { return S.state; }

void wt_core_on_control(const uint8_t *d, int len) {
  if (len < 1) return;
  S.last_activity = hal_time_us();
  uint8_t r[24], *p;
  switch (d[0]) {
    case WT_CMD_START: if (len > 1) S.audio_on = d[1]; start_tracking(false); break;
    case WT_CMD_STOP: stop_tracking(false); break;
    case WT_CMD_TIME_SYNC: {
      uint32_t tok = len >= 5 ? d[1] | d[2] << 8 | d[3] << 16 | (uint32_t)d[4] << 24 : 0;
      p = r; *p++ = WT_MSG_REPLY; *p++ = WT_PROTO_VERSION; p = put16(p, 0); p = put64(p, hal_time_us());
      *p++ = WT_CMD_TIME_SYNC; *p++ = 1; p = put16(p, 0); p = put32(p, tok);
      hal_ble_notify(WT_CHR_CONTROL, r, p - r);      /* replies skip the queue: timing matters */
      break; }
    case WT_CMD_IDENTIFY: S.identify_until = hal_time_us() + IDENTIFY_US; break;
    case WT_CMD_GET_STATUS: send_status(); break;
    case WT_CMD_SET_AUDIO: if (len > 1) { S.audio_on = d[1]; if (S.state == WT_STATE_TRACKING) hal_audio_enable(S.audio_on); } break;
    case WT_CMD_SEND_BACKLOG: drain_backlog(); break;
  }
}

void wt_core_tick(void) {
  uint64_t now = hal_time_us();
  bool c = hal_ble_connected();
  if (c && !S.connected) wt_core_on_connect();
  if (!c && S.connected) wt_core_on_disconnect();
  button(now);
  if (S.state == WT_STATE_TRACKING) {
    if (now >= S.next_frame) {
      pack_sensors();
      S.next_frame += FRAME_US; if (S.next_frame < now) S.next_frame = now + FRAME_US;
    }
    static wt_radio_t rr[64]; int n;
    if ((n = hal_wifi_poll(rr, 64)) > 0) pack_radio(WT_RADIO_WIFI, rr, n);
    if ((n = hal_ble_scan_poll(rr, 64)) > 0) pack_radio(WT_RADIO_BLE, rr, n);
    if (S.audio_on && now >= S.next_audio) { pack_audio(); S.next_audio = now + 64000; }  /* ~1024 samples per message */
    S.last_activity = now;
  }
  drain_backlog();
  if (now >= S.next_status) {
    S.next_status = now + STATUS_US;
    S.batt_mv = hal_batt_mv(); S.charging = hal_charging();
    uint8_t pct = wt_batt_pct(S.batt_mv);
    if (pct <= LOW_BATT_PCT && !S.low_batt_sent && !S.charging) { S.low_batt_sent = true; event(WT_EV_LOW_BATTERY, pct); S.bar_until = now + BAR_SHOW_US; }
    if (pct > LOW_BATT_PCT + 5) S.low_batt_sent = false;
    send_status();
  }
  lights(now);
  if (S.state != WT_STATE_TRACKING && !S.connected && !S.charging && hal_store_used() == 0 &&
      now - S.last_activity > IDLE_SLEEP_US) hal_deep_sleep();
}
