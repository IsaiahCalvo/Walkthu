/* WT-1 device logic: buttons, lights, tracking start/stop, packing sensor data into messages,
 * splitting messages to the Bluetooth packet size, and keeping data in flash while the app is away.
 * No hardware calls except through wt_hal.h. */
#include <string.h>
#include "wt_core.h"
#include "wt_hal.h"
#include "wt_adpcm.h"
#include "wt_store.h"

#define FRAME_US        100000u     /* one sensor message every 100 ms */
#define STATUS_US       5000000u
#define BATT_US         500000u     /* battery is read twice a second and smoothed */
#define IDLE_SLEEP_US   (10u * 60u * 1000000u)   /* 10 min idle and not connected -> deep sleep */
#define BACKLOG_SLEEP_US (15u * 60u * 1000000u)  /* same, when unsent data is waiting in flash (it is kept) */
#define LEFT_ALONE_US   (2ull * 3600u * 1000000u) /* tracking, no phone and not moving for 2 h -> stop */
#define STILL_US        5000000u    /* no movement for 5 s -> slow radio scans */
#define RESUME_OK_US    30000000u   /* tracking this long after a crash counts as recovered */
#define STOP_GRACE_US   1000000u    /* time for the last packets to leave before the low-battery sleep */
#define LONG_PRESS_US   1500000u
#define DEBOUNCE_US     20000u
#define BAR_SHOW_US     3000000u
#define IDENTIFY_US     3000000u
#define MAX_MSG         1024
#define IMU_PER_MSG     60          /* 28 + 60*12 + 32*6 + 8*6 = 988 bytes, inside MAX_MSG */
#define PKT_MAX         260
/* Battery steps (percent from the fuel gauge when there is one, else from the smoothed voltage;
 * the voltage test is the safety net either way). */
#define LOW_BATT_PCT    15          /* tell the app, blink the bar */
#define MIN_BATT_PCT    5           /* minimum mode: slow scans, microphone off */
#define STOP_BATT_PCT   2           /* stop cleanly and sleep until USB power */
#define STOP_BATT_MV    3500        /* ... or a raw reading under this ... (the 3.3 V regulator needs headroom under radio load) */
#define STOP_BATT_COUNT 4           /* ... for 4 readings in a row (2 s), so one radio burst cannot trigger it */
#define START_MIN_MV    3600        /* refuse to start tracking below this without USB power */
/* A haptic motor (PIN_HAPTIC, not driven yet) must never buzz during a radio scan or below about 3.6 V:
 * the two loads together can pull the cell under the regulator's dropout and reset the chip. */
#define MAX_RESUMES     3

wt_stats_t wt_stats;
static struct {
  wt_state_t state;
  bool audio_on, connected, listening, ack_mode, catchup, start_from_button, backlog_from_drop;
  uint16_t msg_seq;
  int resume_frag, resume_room;      /* a stored message partly sent: next fragment, and the fragment size used */
  uint64_t next_frame, next_audio, next_status, next_batt, last_activity, bar_until, identify_until;
  /* button */
  bool btn_raw, btn_stable, long_fired; uint64_t btn_change, btn_down_at;
  /* audio */
  wt_adpcm_t adpcm;
  /* power */
  uint16_t batt_mv; int16_t soc; bool charging, usb, low_sent, min_sent;
  uint8_t power, low_count; uint64_t sleep_at;
  /* movement, radio plan, crash recovery */
  bool still; uint64_t still_since, started_at; int scan_mode;
  uint8_t reset_reason, resumes; uint32_t boot_id;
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

/* The gauge's own percent when it has one; it knows the cell's age and load, the voltage table does not. */
static uint8_t batt_pct(void) { return S.soc >= 0 ? (uint8_t)S.soc : wt_batt_pct(S.batt_mv); }
uint8_t wt_core_batt_pct(void) { return batt_pct(); }

/* Payload bytes per DATA notification. Capped so a larger MTU cannot overrun the packet buffer. */
static int frag_room(void) {
  int room = hal_ble_mtu() - 3 - WT_FRAG_HDR;
  if (room < 16) room = 16;
  if (room > PKT_MAX - WT_FRAG_HDR) room = PKT_MAX - WT_FRAG_HDR;
  return room;
}
static int frag_count(int len, int room) { return (len + room - 1) / room; }

/* Send fragments [from, count) of one message on DATA. Returns the first fragment NOT sent
 * (== count when the message is complete). whole_only: send all of them or none. */
static int send_frags(uint16_t seq, const uint8_t *msg, int len, int from, bool whole_only) {
  int room = frag_room(), count = frag_count(len, room), can = hal_ble_tx_room();
  if (whole_only && can < count - from) return from;
  uint8_t pkt[PKT_MAX];
  int i;
  for (i = from; i < count && can > 0; i++, can--) {
    int n = len - i * room; if (n > room) n = room;
    put16(pkt, seq); pkt[2] = (uint8_t)i; pkt[3] = (uint8_t)count;
    memcpy(pkt + WT_FRAG_HDR, msg + i * room, n);
    if (!hal_ble_notify(WT_CHR_DATA, pkt, n + WT_FRAG_HDR)) break;   /* rare: the rest goes later */
    wt_stats.frags++;
  }
  return i;
}

/* Keep a message in flash. sent_frags: fragments of it that already went out (0 = none). */
static void store_msg(uint16_t seq, uint8_t *msg, int len, int sent_frags) {
  if (!S.listening) S.backlog_from_drop = true;
  if (!(S.ack_mode && S.listening)) msg[2] |= WT_FLAG_BACKLOG;   /* flags low byte */
  bool first = wt_store_unsent() == 0;
  if (!wt_store_push(seq, msg, len)) { wt_stats.dropped_msgs++; return; }
  wt_stats.stored_msgs++;
  if (first && sent_frags > 0) { S.resume_frag = sent_frags; S.resume_room = frag_room(); }
}

/* Every DATA message gets the next msg_seq here, so the app can count what never arrived.
 * Send now if the app is listening and nothing older is waiting, else keep it in flash (in order).
 * With acknowledged delivery on, everything goes through flash and is sent from there. */
static void emit_msg(uint8_t *msg, int len) {
  uint16_t seq = S.msg_seq++;
  int sent = 0;
  if (S.listening && !S.ack_mode && wt_store_unsent() == 0) {
    sent = send_frags(seq, msg, len, 0, true);
    if (sent == frag_count(len, frag_room())) return;
  }
  store_msg(seq, msg, len, sent);
}
static void emit(uint8_t *msg, int len) { wt_stats.msgs++; emit_msg(msg, len); }

static void drain_backlog(void) {
  if (!S.listening) return;
  static uint8_t buf[MAX_MSG];
  for (int k = 0; k < 8; k++) {                              /* a few per tick so live data keeps flowing */
    uint16_t seq;
    int len = wt_store_next(buf, sizeof buf, &seq);
    if (len <= 0) return;
    if (S.catchup) buf[2] |= WT_FLAG_BACKLOG;
    int room = frag_room(), count = frag_count(len, room);
    if (S.resume_frag && (S.resume_room != room || S.resume_frag >= count)) S.resume_frag = 0;
    /* Whole message or nothing, so a message is not left half sent while others wait. The first
     * message of a tick may go out in parts: at a small MTU it would otherwise never fit. */
    int next = send_frags(seq, buf, len, S.resume_frag, k > 0 && S.resume_frag == 0);
    if (next < count) { S.resume_frag = next; S.resume_room = room; return; }
    S.resume_frag = 0;
    wt_store_sent();
    if (!S.ack_mode) wt_store_release();                     /* no acknowledgements: handed to a listening link is enough */
    if (wt_store_unsent() == 0) {
      S.catchup = false;
      if (S.backlog_from_drop) {
        S.backlog_from_drop = false;
        uint8_t m[WT_MSG_HDR + 8], *p = hdr(m, WT_MSG_EVENT, 0, hal_time_us());
        *p++ = WT_EV_BACKLOG_DONE; *p++ = 0; p = put16(p, 0); p = put32(p, 0);
        emit_msg(m, p - m);
      }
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
  p = put16(p, S.batt_mv); *p++ = batt_pct(); *p++ = S.charging;
  *p++ = S.state; *p++ = S.audio_on; p = put16(p, WT_FW_VERSION);
  p = put32(p, wt_store_used()); p = put32(p, wt_store_free() / 1024);
  /* firmware 0.3 additions; older apps stop reading here */
  wt_health_t h = {0, 0, 0}; hal_health(&h);
  if (hal_flash_sectors() < 4 || wt_store_stats.io_errors || wt_store_stats.corrupt) h.flags |= WT_HEALTH_STORE_FAULT;
  if (S.usb) h.flags |= WT_HEALTH_USB_POWER;
  if (S.ack_mode) h.flags |= WT_HEALTH_ACK_MODE;
  *p++ = S.reset_reason; *p++ = S.power; p = put16(p, h.flags);
  p = put16(p, h.i2c_errors); p = put16(p, h.imu_overflows); p = put32(p, S.boot_id);
  p = put16(p, wt_stats.dropped_msgs > 0xFFFF ? 0xFFFF : (uint16_t)wt_stats.dropped_msgs);
  return p - m;
}
uint16_t wt_core_batt_mv(void) { return S.batt_mv; }
static void send_status(void) {
  uint8_t m[WT_STATUS_MAX]; int n = wt_core_status_payload(m);
  if (S.connected) hal_ble_notify(WT_CHR_STATUS, m, n);
}

/* ---------- memory that survives a crash: were we tracking? ---------- */
#define KEEP_LEN 9
static void keep_save(void) {
  uint8_t k[KEEP_LEN] = {'W', 'K', 1, S.state == WT_STATE_TRACKING, S.audio_on, S.start_from_button, S.resumes, 0, 0};
  uint16_t c = wt_crc16(k, 7, 0xFFFF);
  k[7] = (uint8_t)c; k[8] = (uint8_t)(c >> 8);
  hal_keep_save(k, KEEP_LEN);
}
static bool keep_load(uint8_t *k) {
  if (hal_keep_load(k, KEEP_LEN) != KEEP_LEN || k[0] != 'W' || k[1] != 'K' || k[2] != 1) return false;
  return wt_crc16(k, 7, 0xFFFF) == (uint16_t)(k[7] | k[8] << 8);
}

/* ---------- tracking ---------- */
static void pack_sensors(void);
static void set_scan(void) {
  int m = S.state != WT_STATE_TRACKING ? WT_SCAN_OFF
        : S.power >= WT_POWER_MINIMUM ? WT_SCAN_MIN
        : (S.still && hal_time_us() - S.still_since >= STILL_US) ? WT_SCAN_STILL : WT_SCAN_WALK;
  if (m != S.scan_mode) { S.scan_mode = m; hal_radio_scan(m); }
}
static void set_audio(void) { hal_audio_enable(S.state == WT_STATE_TRACKING && S.audio_on && S.power < WT_POWER_MINIMUM); }

static void start_tracking(bool from_button, bool resumed) {
  if (S.state != WT_STATE_IDLE) return;                 /* tracking already, or stopping for low battery */
  if (!S.usb && S.batt_mv && S.batt_mv < START_MIN_MV) { /* too empty to start: say so, stay idle */
    event(WT_EV_LOW_BATTERY, batt_pct()); S.bar_until = hal_time_us() + BAR_SHOW_US; send_status();
    return;
  }
  S.state = WT_STATE_TRACKING; S.start_from_button = from_button;
  S.started_at = hal_time_us(); S.still = false;
  if (!resumed) S.resumes = 0;
  hal_sensors_enable(true); set_scan(); set_audio();
  S.adpcm.pred = 0; S.adpcm.index = 0;
  S.next_frame = hal_time_us() + FRAME_US;
  keep_save();
  event(WT_EV_START, (from_button ? 1u : 0u) | (resumed ? 2u : 0u));
  send_status();
}
static void stop_tracking(uint32_t why) {
  if (S.state != WT_STATE_TRACKING) return;
  /* flush what is buffered before powering down */
  pack_sensors();
  S.state = WT_STATE_IDLE;
  hal_sensors_enable(false); set_scan(); set_audio();
  keep_save();
  event(WT_EV_STOP, why);
  send_status();
}

/* Is the wearer moving? Decides the radio scan rate and the "left alone" stop. */
static void movement(const wt_imu_t *v, int n) {
  if (n == 0) { S.still = false; return; }             /* no motion data: assume moving */
  int16_t lo[3] = {v[0].ax, v[0].ay, v[0].az}, hi[3] = {v[0].ax, v[0].ay, v[0].az};
  bool moving = false;
  for (int i = 0; i < n; i++) {
    const int16_t a[3] = {v[i].ax, v[i].ay, v[i].az}, g[3] = {v[i].gx, v[i].gy, v[i].gz};
    for (int k = 0; k < 3; k++) {
      if (a[k] < lo[k]) lo[k] = a[k];
      if (a[k] > hi[k]) hi[k] = a[k];
      if (g[k] > 164 || g[k] < -164) moving = true;      /* turning faster than 5 deg/s */
    }
  }
  for (int k = 0; k < 3; k++) if (hi[k] - lo[k] > 328) moving = true;   /* accel swing over 0.08 g */
  if (moving) S.still = false;
  else if (!S.still) { S.still = true; S.still_since = hal_time_us(); }
}

static void pack_sensors(void) {
  static wt_imu_t imu[IMU_PER_MSG]; static wt_mag_t mag[32]; static wt_baro_t baro[8];
  static uint8_t m[MAX_MSG];
  for (int round = 0; round < 4; round++) {              /* more rounds only to catch up after a stall */
    uint64_t ti = 0, tm = 0, tb = 0; uint32_t pi = 5000, pm = 10000, pb = 40000;
    int ni = hal_imu_read(imu, IMU_PER_MSG, &ti, &pi), nm = hal_mag_read(mag, 32, &tm, &pm), nb = hal_baro_read(baro, 8, &tb, &pb);
    if (ni + nm + nb == 0) return;
    movement(imu, ni);
    uint64_t t0 = ni ? ti : nm ? tm : tb;          /* header time = first IMU sample */
    uint8_t *p = hdr(m, WT_MSG_SENSOR, 0, t0);
    p = put16(p, pi); *p++ = ni; *p++ = nm; p = put16(p, pm); *p++ = nb; *p++ = 0;
    p = put32(p, (uint32_t)(int32_t)(nm ? (int64_t)tm - (int64_t)t0 : 0));   /* signed offsets */
    p = put32(p, (uint32_t)(int32_t)(nb ? (int64_t)tb - (int64_t)t0 : 0));
    for (int i = 0; i < ni; i++) { p = put16(p, imu[i].ax); p = put16(p, imu[i].ay); p = put16(p, imu[i].az);
                                   p = put16(p, imu[i].gx); p = put16(p, imu[i].gy); p = put16(p, imu[i].gz); }
    for (int i = 0; i < nm; i++) { p = put16(p, mag[i].x); p = put16(p, mag[i].y); p = put16(p, mag[i].z); }
    for (int i = 0; i < nb; i++) { p = put32(p, baro[i].p_raw); p = put16(p, baro[i].t_centi); }
    wt_stats.sensor_msgs++;
    emit(m, p - m);
    if (ni < IMU_PER_MSG) return;
  }
}

static void pack_radio(int kind, wt_radio_t *r, int n) {
  static uint8_t m[WT_MSG_HDR + 2 + 60 * 8];
  while (n > 0) {
    int k = n > 60 ? 60 : n;
    uint8_t *p = hdr(m, WT_MSG_RADIO, 0, hal_time_us());
    *p++ = kind; *p++ = k;
    for (int i = 0; i < k; i++) { memcpy(p, r[i].addr, 6); p[6] = (uint8_t)r[i].rssi; p[7] = r[i].ch; p += 8; }
    wt_stats.radio_msgs++;
    emit(m, p - m); r += k; n -= k;
  }
}

static void pack_audio(void) {
  static int16_t pcm[1600]; static uint8_t m[WT_MSG_HDR + 8 + 512];
  uint64_t t0;
  int n = hal_audio_read(pcm, 1600, &t0) & ~1;
  if (n <= 0) return;
  for (int off = 0; off < n; off += 1024) {      /* 1024 samples = 64 ms -> 512 bytes */
    int k = n - off > 1024 ? 1024 : n - off;
    uint8_t *p = hdr(m, WT_MSG_AUDIO, 0, t0 + (uint64_t)off * 1000000 / 16000);
    p = put16(p, 16000); p = put16(p, k); p = put16(p, (uint16_t)S.adpcm.pred); *p++ = S.adpcm.index; *p++ = 0;
    wt_adpcm_encode(&S.adpcm, pcm + off, k, p); p += k / 2;
    wt_stats.audio_msgs++;
    emit(m, p - m);
  }
}

/* ---------- battery: warn at 15 %, minimum mode at 5 %, clean stop at 2 % or under 3.50 V for 2 s ---------- */
static void battery(uint64_t now) {
  uint16_t raw = hal_batt_mv();
  int soc = hal_batt_soc(); S.soc = (int16_t)(soc > 100 ? 100 : soc < 0 ? -1 : soc);
  S.charging = hal_charging(); S.usb = hal_usb_power();
  if (raw) {                                             /* smooth over about 2 s; rounds away from zero so it settles exactly */
    int d = (int)raw - (int)S.batt_mv;
    S.batt_mv = S.batt_mv ? (uint16_t)((int)S.batt_mv + (d + (d > 0 ? 3 : -3)) / 4) : raw;
  }
  if (S.usb || !raw) {                                   /* on USB power (or no reading) nothing is cut back */
    S.low_count = 0;
    if (S.usb && S.power != WT_POWER_OK) {
      if (S.power == WT_POWER_STOPPING) { S.state = WT_STATE_IDLE; S.last_activity = now; }
      S.power = WT_POWER_OK; set_audio();
    }
    return;
  }
  uint8_t pct = batt_pct();
  if (pct <= STOP_BATT_PCT || raw < STOP_BATT_MV) { if (S.low_count < 255) S.low_count++; } else S.low_count = 0;
  if (S.power == WT_POWER_STOPPING) return;
  if (S.low_count >= STOP_BATT_COUNT) {
    /* Clean stop: flush sensors into a last message, radios and microphone off, tell the app,
     * then sleep until USB power comes. Everything unsent is already in flash. */
    S.power = WT_POWER_STOPPING;
    stop_tracking(WT_STOP_LOW_BATTERY);
    event(WT_EV_LOW_BATTERY, pct);
    S.state = WT_STATE_SLEEP_SOON; S.sleep_at = now + STOP_GRACE_US;
    send_status();
  } else if (pct <= MIN_BATT_PCT && S.power < WT_POWER_MINIMUM) {
    S.power = WT_POWER_MINIMUM; set_audio();
    event(WT_EV_LOW_BATTERY, pct); S.bar_until = now + BAR_SHOW_US;
    send_status();
  } else if (pct <= LOW_BATT_PCT && S.power < WT_POWER_LOW) {
    S.power = WT_POWER_LOW;
    event(WT_EV_LOW_BATTERY, pct); S.bar_until = now + BAR_SHOW_US;
  } else if (S.power == WT_POWER_MINIMUM && pct > MIN_BATT_PCT + 5) { S.power = WT_POWER_LOW; set_audio(); }
  else if (S.power == WT_POWER_LOW && pct > LOW_BATT_PCT + 5) S.power = WT_POWER_OK;
}

/* ---------- lights ---------- */
static void lights(uint64_t now) {
  bool st = false, b[3] = {false, false, false};
  uint8_t pct = batt_pct();
  bool blink = (now / 250000) & 1;
  if (now < S.identify_until) { st = b[0] = b[1] = b[2] = blink; }
  else if (S.power == WT_POWER_STOPPING) b[0] = (now / 125000) & 1;     /* empty: fast blink, then sleep */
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
      if (S.state == WT_STATE_TRACKING) stop_tracking(WT_STOP_BUTTON); else start_tracking(true, false);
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
  S.last_activity = now; S.next_status = now; S.next_batt = now; S.bar_until = now + BAR_SHOW_US;
  S.batt_mv = hal_batt_mv(); S.soc = -1; S.charging = hal_charging(); S.usb = hal_usb_power();
  hal_sensors_enable(false); hal_radio_scan(WT_SCAN_OFF); hal_audio_enable(false);
  /* Flash backlog: find what an earlier boot left, and carry on its message numbering. */
  wt_store_init();
  uint16_t last;
  if (wt_store_last_seq(&last)) S.msg_seq = (uint16_t)(last + 1);
  bool left = wt_store_used() > 0;
  /* Tell the app this is a new boot: the device clock restarted, so times before and after this
   * event must not be mixed. The boot id lets it tell two boots apart. */
  S.reset_reason = hal_reset_reason(); S.boot_id = hal_random32() & 0xFFFFFF;
  event(WT_EV_BOOT, (uint32_t)S.reset_reason << 24 | S.boot_id);
  S.backlog_from_drop = left;
  /* A crash or watchdog reset in the middle of a walk: carry on tracking. Not after a power cut or
   * brownout (the battery is the problem then), and not if it keeps crashing. */
  uint8_t k[KEEP_LEN];
  bool soft = S.reset_reason == WT_RESET_CRASH || S.reset_reason == WT_RESET_WATCHDOG || S.reset_reason == WT_RESET_SOFTWARE;
  if (keep_load(k) && k[3] && soft && k[6] < MAX_RESUMES) {
    S.audio_on = k[4]; S.resumes = (uint8_t)(k[6] + 1);
    start_tracking(k[5], true);
  }
  if (S.state != WT_STATE_TRACKING) keep_save();
}

static void set_listening(bool on) {
  S.listening = on; S.resume_frag = 0;
  if (on) S.catchup = wt_store_unsent() > 0;
  else { S.ack_mode = false; wt_store_rewind(); }        /* sent but not released: send again next time */
}
void wt_core_on_connect(void) { S.connected = true; S.last_activity = hal_time_us(); send_status(); }
void wt_core_on_disconnect(void) { S.connected = false; S.last_activity = hal_time_us(); if (S.listening) set_listening(false); }
wt_state_t wt_core_state(void) { return S.state; }

/* Follow the link: connected, and is the app listening on DATA? */
static void link_state(void) {
  bool c = hal_ble_connected(), l = c && hal_ble_subscribed();
  if (c && !S.connected) wt_core_on_connect();
  if (!c && S.connected) wt_core_on_disconnect();
  if (l != S.listening) set_listening(l);
}

void wt_core_on_control(const uint8_t *d, int len) {
  if (len < 1) return;
  S.last_activity = hal_time_us();
  uint8_t r[24], *p;
  switch (d[0]) {
    case WT_CMD_START: if (len > 1) S.audio_on = d[1]; start_tracking(false, false); break;
    case WT_CMD_STOP: stop_tracking(WT_STOP_APP); break;
    case WT_CMD_TIME_SYNC: {
      uint32_t tok = len >= 5 ? d[1] | d[2] << 8 | d[3] << 16 | (uint32_t)d[4] << 24 : 0;
      p = r; *p++ = WT_MSG_REPLY; *p++ = WT_PROTO_VERSION; p = put16(p, 0); p = put64(p, hal_time_us());
      *p++ = WT_CMD_TIME_SYNC; *p++ = 1; p = put16(p, 0); p = put32(p, tok);
      hal_ble_notify(WT_CHR_CONTROL, r, p - r);      /* replies skip the queue: timing matters */
      break; }
    case WT_CMD_IDENTIFY: S.identify_until = hal_time_us() + IDENTIFY_US; break;
    case WT_CMD_GET_STATUS: send_status(); break;
    case WT_CMD_SET_AUDIO: if (len > 1) { S.audio_on = d[1]; set_audio(); keep_save(); } break;
    case WT_CMD_SEND_BACKLOG: drain_backlog(); break;
    case WT_CMD_ACK:
      link_state();                                  /* it can arrive before the next tick has seen the subscription */
      if (!S.listening) break;
      S.ack_mode = true;
      if (len >= 3) wt_store_ack((uint16_t)(d[1] | d[2] << 8));
      break;
  }
}

void wt_core_tick(void) {
  uint64_t now = hal_time_us();
  link_state();
  button(now);
  if (S.state == WT_STATE_TRACKING) {
    if (now >= S.next_frame) {
      pack_sensors();
      S.next_frame += FRAME_US; if (S.next_frame < now) S.next_frame = now + FRAME_US;
    }
    static wt_radio_t rr[64]; int n;
    if ((n = hal_wifi_poll(rr, 64)) > 0) pack_radio(WT_RADIO_WIFI, rr, n);
    if ((n = hal_ble_scan_poll(rr, 64)) > 0) pack_radio(WT_RADIO_BLE, rr, n);
    if (S.audio_on && S.power < WT_POWER_MINIMUM && now >= S.next_audio) { pack_audio(); S.next_audio = now + 64000; }  /* ~1024 samples per message */
    S.last_activity = now;
    set_scan();
    if (S.resumes && now - S.started_at > RESUME_OK_US) { S.resumes = 0; keep_save(); }
    if (!S.connected && S.still && now - S.still_since >= LEFT_ALONE_US) stop_tracking(WT_STOP_LEFT_ALONE);
  }
  drain_backlog();
  if (now >= S.next_batt) { S.next_batt = now + BATT_US; battery(now); }
  if (now >= S.next_status) { S.next_status = now + STATUS_US; send_status(); }
  lights(now);
  if (S.power == WT_POWER_STOPPING) { if (now >= S.sleep_at) hal_deep_sleep(WT_WAKE_USB); return; }
  /* Idle, no phone, no USB power: sleep. Unsent data is safe in flash, so it only delays sleep a little. */
  if (S.state == WT_STATE_IDLE && !S.connected && !S.usb &&
      now - S.last_activity > (wt_store_used() ? BACKLOG_SLEEP_US : IDLE_SLEEP_US)) hal_deep_sleep(WT_WAKE_ANY);
}
