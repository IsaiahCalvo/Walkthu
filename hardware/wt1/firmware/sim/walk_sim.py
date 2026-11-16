"""Simulated walk for WT-1. Makes what the device's sensors would feel on a known route through
the test building, plus what the app does (start point, Nodes, time sync, link drop).

Outputs (in OUT dir):
  walk.bin   records for the firmware simulator (see sim_main.c)
  truth.json the true path (10 Hz) and events, for scoring only
  app.json   what the Walkthru app knows: start point, Nodes, "I am here" taps, time-sync timings
  plan.json  the plan (walls, scale) the tracker may use
  floor-1.svg, floor-2.svg  the Pages
"""
import importlib, json, math, os, struct, sys
import numpy as np
B = importlib.import_module(os.environ.get("BUILDING", "building"))   # building.py, school.py, warehouse.py, tower.py

OUT = sys.argv[1] if len(sys.argv) > 1 else "out"
SEED = int(sys.argv[2]) if len(sys.argv) > 2 else 7
os.makedirs(OUT, exist_ok=True)
rng = np.random.default_rng(SEED)
HARD = float(os.environ.get("HARD", "1"))   # >1 scales sensor errors up
PLAN_ERROR = os.environ.get("PLAN_ERROR") == "1"   # the plan shows a wall where room 203's door is
MOUNT = os.environ.get("MOUNT", "belt")      # belt | lanyard (swings, hangs on the chest) | pocket (loose, tilted)
TWIST = float(os.environ.get("TWIST", "0"))  # degrees the device turns on the body part-way through (lanyard flips, pocket shifts)
NODE_FAR = float(os.environ.get("NODE_FAR", "0"))   # share of Nodes dropped from across the room (6 to 10 m off)
START_OFF = float(os.environ.get("START_OFF", "0.4"))  # how far off the start tap is, metres (1 sigma)
FS = 200.0; DT = 1 / FS
G = 9.80665

# ---------------- route ----------------
# legs: ("walk", [(x,y),...], floor) | ("pause", seconds, tag) | ("stairs", [...]) | ("elevator", dz) | ("turn", deg)
F1, F2 = 0, 1
DEFAULT_ROUTE = [
    ("pause", 15, "start"),
    ("walk", [(5, 11.5), (12, 11.5), (12, 10), (12, 6)]),
    ("pause", 20, "node:Camera in 102"),
    ("walk", [(12, 6), (12, 10), (12, 11.5), (25, 11.5), (25, 13), (25, 18)]),
    ("pause", 15, "node:Card reader 113"),
    ("walk", [(25, 18), (25, 13), (25, 11.5), (35.5, 11.5), (35.5, 10), (34, 8.5)]),
    ("stairs", [(34, 8.5), (34, 1.8)], 0.0, 2.0),
    ("walk", [(34, 1.8), (35, 1.2), (37, 1.2), (38, 1.8)]),
    ("stairs", [(38, 1.8), (38, 8.5)], 2.0, 4.0),
    ("walk", [(38, 8.5), (36.5, 9.4), (35.5, 10), (35.5, 11.5), (20, 11.5), (20, 10), (20, 5)]),
    ("pause", 20, "node:Camera in 203|mark"),
    ("walk", [(20, 5), (20, 10), (20, 11.5)]),
    ("pause", 8, "node_other_floor:Panel on Floor 1 (customer remark)"),
    ("walk", [(20, 11.5), (15, 11.5), (15, 13), (15, 19)]),
    ("pause", 15, "node:Motion sensor 212"),
    ("walk", [(15, 19), (15, 13), (15, 11.5), (3.2, 11.5), (1.2, 11.5)]),
    ("pause", 6, "elevator_wait"),
    ("elevator", -4.0),
    ("pause", 3, "elevator_arrive"),
    ("walk", [(1.2, 11.5), (3.2, 11.5), (5, 11.5)]),
    ("pause", 12, "end"),
]

route = getattr(B, "ROUTE", DEFAULT_ROUTE)
START = getattr(B, "START", (5.0, 11.5))
NFLOORS = getattr(B, "FLOORS", 2)

def smooth_heading(h_target, h_prev, tau=0.25):
    d = (h_target - h_prev + math.pi) % (2 * math.pi) - math.pi
    return h_prev + d * min(1.0, DT / tau)

T = []  # rows: t, x, y, z, floor, heading(plan, rad, 0 = +x, CW positive since y down), speed, stepping(0/1), stair(0/1)
state = dict(t=0.0, x=START[0], y=START[1], z=0.0, h=0.0, phase=0.0)
events = []

def emit(x, y, z, h, v, stepping, mode):
    T.append((state["t"], x, y, z, int(round(z / B.FLOOR_HEIGHT)) if mode != "elev" else int(math.floor((z + 0.5) / B.FLOOR_HEIGHT)), h, v, stepping, mode))
    state["t"] += DT

def walk_poly(pts, z0=None, z1=None, speed=1.3):
    pts = [np.array(p, float) for p in pts]
    total = sum(np.linalg.norm(b - a) for a, b in zip(pts, pts[1:]))
    s = 0.0; seg = 0; pos = pts[0].copy(); done = 0.0
    zstart = state["z"] if z0 is None else z0
    v = 0.0
    while seg < len(pts) - 1:
        a, b = pts[seg], pts[seg + 1]; L = np.linalg.norm(b - a)
        d = (b - a) / max(L, 1e-9)
        remaining = total - done
        # accelerate / slow down near the end and at corners
        corner = 1.0
        if seg < len(pts) - 2:
            d2 = pts[seg + 2] - b; d2 /= max(np.linalg.norm(d2), 1e-9)
            ang = math.acos(max(-1, min(1, float(d @ d2))))
            dist_to_corner = L - s
            if dist_to_corner < 1.2: corner = max(0.45, 1 - 0.55 * ang / math.pi * 2 * (1.2 - dist_to_corner) / 1.2)
        vt = speed * min(1.0, corner, max(0.3, remaining / 1.0))
        v += max(-2.0 * DT, min(1.5 * DT, vt - v))
        step = v * DT
        s += step; done += step
        if s >= L:
            s -= L; seg += 1
            if seg >= len(pts) - 1: pos = pts[-1].copy(); break
            a, b = pts[seg], pts[seg + 1]; d = (b - a) / max(np.linalg.norm(b - a), 1e-9)
        pos = a + d * s
        target_h = math.atan2(d[1], d[0])
        state["h"] = smooth_heading(target_h, state["h"])
        if z1 is not None: state["z"] = zstart + (z1 - zstart) * min(1.0, done / total)
        state["x"], state["y"] = float(pos[0]), float(pos[1])
        emit(state["x"], state["y"], state["z"], state["h"], v, 1, "stair" if z1 is not None else "walk")
    # come to rest
    for _ in range(int(0.4 * FS)):
        emit(state["x"], state["y"], state["z"], state["h"], 0.0, 0, "walk")

for leg in route:
    kind = leg[0]
    if kind == "walk": walk_poly(leg[1])
    elif kind == "stairs": walk_poly(leg[1], leg[2], leg[3], speed=0.55)
    elif kind == "pause":
        t0 = state["t"]
        for tag in leg[2].split("|"):
            events.append(dict(t=t0 + (leg[1] * 0.4 if tag != "start" else 2.0), tag=tag, x=state["x"], y=state["y"],
                               floor=int(round(state["z"] / B.FLOOR_HEIGHT))))
        for _ in range(int(leg[1] * FS)):
            state["h"] = state["h"] + 0.0  # standing, small sway added later
            emit(state["x"], state["y"], state["z"], state["h"], 0.0, 0, "stand")
    elif kind == "elevator":
        dz = leg[1]; vmax = 0.6; acc = 0.5
        z0 = state["z"]; vz = 0.0; zz = 0.0; sgn = 1 if dz > 0 else -1
        while abs(zz) < abs(dz) - 1e-3:
            rem = abs(dz) - abs(zz)
            if rem <= vz * vz / (2 * acc) + 1e-4: vz = max(0.02, vz - acc * DT)
            else: vz = min(vmax, vz + acc * DT)
            zz += sgn * vz * DT
            state["z"] = z0 + zz
            emit(state["x"], state["y"], state["z"], state["h"], 0.0, 0, "elev")
        state["z"] = z0 + dz

T = np.array([r[:8] for r in T], float); modes = [r[8] for r in T.tolist()] if False else None
t = T[:, 0]; X = T[:, 1]; Y = T[:, 2]; Z = T[:, 3]; FL = T[:, 4]; HD = T[:, 5]; V = T[:, 6]; STEP = T[:, 7]
N = len(t); DUR = t[-1]
print(f"route: {DUR:.0f} s, {N} samples, path {np.sum(np.hypot(np.diff(X), np.diff(Y))):.0f} m")

# ---------------- body motion -> sensor truth ----------------
# world frame W: x = plan x, y = -plan y, z up. Plan heading h (y down) -> world yaw = -h
yaw = -np.unwrap(HD)
# gait: phase advances with steps. step length grows with speed
stepf = np.where(STEP > 0, np.clip(V / np.maximum(0.25, 0.42 + 0.23 * V), 0.9, 2.2), 0.0)
on_stairs = np.r_[np.abs(np.diff(Z)) > 1e-5, False] & (STEP > 0)
stepf = np.where(on_stairs, 1.7, stepf)
phase = np.cumsum(2 * math.pi * stepf * DT)
amp = np.clip(V / 1.3, 0, 1.3)
amp = np.where(on_stairs, 1.1, amp)
# smooth the gait in/out over ~0.3 s
k = np.ones(int(0.3 * FS)) / int(0.3 * FS); amp = np.convolve(amp, k, "same")
a_body_up = 2.6 * amp * np.sin(phase) + 0.5 * amp * np.sin(2 * phase + 0.7)
a_body_fwd = 1.1 * amp * np.sin(phase + 1.3)
a_body_lat = 0.55 * amp * np.sin(phase / 2)
roll = np.deg2rad(3.0) * amp * np.sin(phase / 2)
pitch = np.deg2rad(2.0) * amp * np.sin(phase + 0.4)
yaw_w = yaw + np.deg2rad(3.5) * amp * np.sin(phase / 2 + 0.3)
# standing sway (person shifts and turns a little while talking)
sway = np.deg2rad(4) * np.sin(2 * math.pi * 0.07 * t) * (STEP == 0)
yaw_w = yaw_w + np.convolve(sway, np.ones(200) / 200, "same")
# path acceleration in world
vx = np.gradient(X, DT); vy = -np.gradient(Y, DT); vz = np.gradient(Z, DT)
ax_w = np.gradient(vx, DT); ay_w = np.gradient(vy, DT); az_w = np.gradient(vz, DT)
kk = np.ones(20) / 20
ax_w, ay_w, az_w = (np.convolve(a, kk, "same") for a in (ax_w, ay_w, az_w))
cy, sy = np.cos(yaw_w), np.sin(yaw_w)
a_w = np.stack([ax_w + a_body_fwd * cy - a_body_lat * sy,
                ay_w + a_body_fwd * sy + a_body_lat * cy,
                az_w + a_body_up + G], 1)

def rot_zyx(yw, p, r):
    cz, sz, cp, sp, cr, sr = np.cos(yw), np.sin(yw), np.cos(p), np.sin(p), np.cos(r), np.sin(r)
    R = np.empty((len(yw), 3, 3))
    R[:, 0, 0] = cz * cp; R[:, 0, 1] = cz * sp * sr - sz * cr; R[:, 0, 2] = cz * sp * cr + sz * sr
    R[:, 1, 0] = sz * cp; R[:, 1, 1] = sz * sp * sr + cz * cr; R[:, 1, 2] = sz * sp * cr - cz * sr
    R[:, 2, 0] = -sp;     R[:, 2, 1] = cp * sr;                R[:, 2, 2] = cp * cr
    return R
R_body = rot_zyx(yaw_w, pitch, roll)              # body -> world (body x forward, y left, z up)
# belt clip on the right hip, card standing up: device z out of the face (body -y), device y up (body z), device x forward-ish, tilted 9 deg
def Rm():
    base = np.array([[1, 0, 0], [0, 0, -1], [0, 1, 0]], float).T  # columns: device axes in body frame
    base = np.array([[1, 0, 0], [0, 0, 1], [0, -1, 0]], float)     # device x=body x, device y=body z, device z=-body y
    tilt = math.radians({"belt": 9, "lanyard": 14, "pocket": 28}[MOUNT]); ct, st = math.cos(tilt), math.sin(tilt)
    Rt = np.array([[ct, 0, st], [0, 1, 0], [-st, 0, ct]])
    return Rt @ base.T
R_mount = Rm()                                      # device -> body
# how the device moves on the body: a lanyard swings with each step and can flip; a pocket shifts
swing_deg = {"belt": 0.0, "lanyard": 9.0, "pocket": 4.0}[MOUNT]
dev_yaw = np.deg2rad(swing_deg) * amp * np.sin(phase / 2 + 1.1) + np.deg2rad(swing_deg * 0.5) * np.convolve(rng.normal(0, 1, N), np.ones(400) / 400, "same") * 20 * amp
if TWIST:
    tw_t = 0.45 * DUR
    dev_yaw = dev_yaw + np.deg2rad(TWIST) / (1 + np.exp(-(t - tw_t) / 0.4))
dev_pitch = np.deg2rad(swing_deg * 0.6) * amp * np.sin(phase + 0.5)
R_wear = rot_zyx(dev_yaw, dev_pitch, np.zeros(N))   # extra turn of the device about the body's up axis
R_dev = R_body @ R_wear @ R_mount                   # device -> world
acc_dev = np.einsum("nji,nj->ni", R_dev, a_w)       # R^T a
# gyro from rotation increments
dR = np.einsum("nji,njk->nik", R_dev[:-1], R_dev[1:])
w = np.stack([dR[:, 2, 1] - dR[:, 1, 2], dR[:, 0, 2] - dR[:, 2, 0], dR[:, 1, 0] - dR[:, 0, 1]], 1) / (2 * DT)
gyr_dev = np.vstack([w, w[-1:]])                    # rad/s

# magnetic field: Earth (NYC: 20 uT horizontal, 46 uT down), building north 25 deg left of page-up
north_yaw = math.radians(90 + 25)
B_earth = np.array([20 * math.cos(north_yaw), 20 * math.sin(north_yaw), -46.0])
cols = getattr(B, "COLUMNS", [(x, y) for x in range(0, 41, 8) for y in (0, 10, 13, 24)])
def B_dist(x, y, z):
    b = np.zeros((len(x), 3))
    for cx, cyy in cols:
        dx = x - cx; dy = -(y - cyy); r2 = dx * dx + dy * dy + 0.6
        s = 9.0 / r2
        b[:, 0] += s * dx / np.sqrt(r2) * 0.8; b[:, 1] += s * dy / np.sqrt(r2) * 0.8; b[:, 2] += s * 0.6
    for zone, add in ((getattr(B, "ELEVATOR", None), [35, -20, 25]), (getattr(B, "STAIRS", None), [6, 8, -5])):
        if zone:
            inz = (x > zone["x"][0]) & (x < zone["x"][1]) & (y > zone["y"][0]) & (y < zone["y"][1])
            b[inz] += add
    return b
Bw = B_earth + B_dist(X, Y, Z)
mag_dev = np.einsum("nji,nj->ni", R_dev, Bw)

# ---------------- sensor errors ----------------
# gyro zero point: a fixed offset, a slow wander, and a warm-up shift (ICM-42688-P: about 0.005 dps per deg C).
# GYRO_WANDER=1 is a pessimistic real chip (about 0.04 dps after 10 minutes); the first runs used 12, far worse than real.
GW = float(os.environ.get("GYRO_WANDER", "1"))
gyro_bias = (HARD * np.deg2rad(np.array([0.35, -0.5, 0.25]))
             + np.cumsum(rng.normal(0, np.deg2rad(0.000125 * GW), (N, 3)), 0)
             + GW * np.deg2rad(np.array([0.02, -0.03, 0.025]))[None, :] * (1 - np.exp(-t / 240))[:, None])
gyro = gyr_dev * (1 + 0.004 * HARD) + gyro_bias + rng.normal(0, HARD * np.deg2rad(0.05), (N, 3))
accel = acc_dev * 1.003 + HARD * np.array([0.12, -0.08, 0.15]) + rng.normal(0, 0.012 * HARD, (N, 3))
hard_iron = np.array([7.5, -4.0, 11.0])
mag = mag_dev + hard_iron + rng.normal(0, 0.3, (N, 3))
p_hpa = 1013.25 * (1 - 2.25577e-5 * (Z + 12.0)) ** 5.25588 + 0.4 * t / 3600 + 0.05 * np.sin(2 * math.pi * t / 400)
p_meas = p_hpa + rng.normal(0, 0.008, N)
temp_c = 23.0 + 0.4 * np.sin(t / 300)

# ---------------- device clock, link, app ----------------
BOOT = 3.0                     # device was switched on 3 s before t=0
DRIFT = 31e-6                  # device crystal runs 31 ppm fast
APP_EPOCH_MS = 1_763_300_000_000.0
def dev_us(tt): return np.round((tt + BOOT) * (1 + DRIFT) * 1e6).astype(np.int64)
def app_ms(tt): return APP_EPOCH_MS + tt * 1000.0

recs = []  # (dev_t_us, kind, bytes)
def R_(tt, kind, body): recs.append((int(dev_us(np.array([tt]))[0]), kind, body))

i16 = lambda v: int(max(-32768, min(32767, round(v))))
imu_idx = np.arange(0, N)                     # IMU 200 Hz, sensor clock 0.2% slow
t_imu = t[0] + np.arange(N) * DT * 1.002
t_imu = t_imu[t_imu <= DUR]
def interp(arr, tt): return np.stack([np.interp(tt, t, arr[:, j]) for j in range(arr.shape[1])], 1)
A_i = interp(accel, t_imu); G_i = interp(gyro, t_imu)
for k in range(len(t_imu)):
    a = A_i[k] / G * 4096; g = np.rad2deg(G_i[k]) * 32.8
    R_(t_imu[k], b'I', struct.pack("<6h", *[i16(v) for v in (*a, *g)]))
t_mag = np.arange(0, DUR, 0.01 * 1.001); M_i = interp(mag, t_mag)
for k in range(len(t_mag)):
    R_(t_mag[k], b'M', struct.pack("<3h", *[i16(v / 0.15) for v in M_i[k]]))
t_bar = np.arange(0.013, DUR, 0.04); P_i = np.interp(t_bar, t, p_meas); TC = np.interp(t_bar, t, temp_c)
for k in range(len(t_bar)):
    R_(t_bar[k], b'B', struct.pack("<Ih", int(round(P_i[k] * 4096)), int(round(TC[k] * 100))))

# Wi-Fi scans every 2.5 s, Bluetooth beacons every 1 s between
def mac(i, kind): return bytes([0x02 if kind else 0xD4, 0x5E, 0x89, 0x10 + kind, i // 256, i % 256])
walls = B.walls()
def n_walls(x0, y0, x1, y1):
    c = 0
    for (a, b, cc, d) in walls:
        den = (x1 - x0) * (d - b) - (y1 - y0) * (cc - a)
        if abs(den) < 1e-9: continue
        ua = ((a - x0) * (d - b) - (b - y0) * (cc - a)) / den
        ub = ((a - x0) * (y1 - y0) - (b - y0) * (x1 - x0)) / den
        if 0 < ua < 1 and 0 < ub < 1: c += 1
    return c
shadow = {}
for ts in np.arange(1.0, DUR, 2.5):
    j = int(ts * FS); x, y, z = X[j], Y[j], Z[j]; fl = z / B.FLOOR_HEIGHT
    seen = []
    for i, (f, ax_, ay_) in enumerate(B.APS):
        d = math.sqrt((x - ax_) ** 2 + (y - ay_) ** 2 + ((f - fl) * B.FLOOR_HEIGHT) ** 2 + 1)
        key = (i, int(x // 3), int(y // 3), int(round(fl)))
        if key not in shadow: shadow[key] = rng.normal(0, 3.5)
        rssi = -38 - 10 * 2.6 * math.log10(d) - 3.0 * n_walls(x, y, ax_, ay_) - 14 * abs(f - fl) + shadow[key] + rng.normal(0, 2)
        if rssi > -92: seen.append(mac(i, 0) + struct.pack("<bB", int(rssi), 1 + 5 * (i % 3)))
    R_(ts + 0.12, b'W', bytes([len(seen)]) + b"".join(seen))
BEACONS = getattr(B, "BEACONS", [(0, 9, 11.5), (0, 30, 11.5), (1, 9, 11.5), (1, 30, 11.5), (0, 36, 5), (1, 36, 5)])
for ts in np.arange(1.6, DUR, 1.0):
    j = int(ts * FS); x, y, z = X[j], Y[j], Z[j]; fl = z / B.FLOOR_HEIGHT; seen = []
    for i, (f, bx, by) in enumerate(BEACONS):
        d = math.sqrt((x - bx) ** 2 + (y - by) ** 2 + ((f - fl) * 4) ** 2 + 0.5)
        rssi = -60 - 20 * math.log10(d) - 12 * abs(f - fl) + rng.normal(0, 4)
        if rssi > -95: seen.append(mac(i, 1) + struct.pack("<bB", int(rssi), 37 + i % 3))
    if seen: R_(ts, b'L', bytes([len(seen)]) + b"".join(seen))

# Microphone, 16 kHz: room noise, voices while standing at Nodes
AUD_FS = 16000
blk = 320
talk = np.zeros(int(DUR * AUD_FS) + blk)
for e in events:
    if e["tag"].startswith("node"):
        a = int((e["t"] - 4) * AUD_FS); b = int((e["t"] + 4) * AUD_FS); talk[a:b] = 1
for s0 in range(int(1.0 * AUD_FS), int(DUR * AUD_FS) - blk, blk):
    tt = (s0 + np.arange(blk)) / AUD_FS
    x = rng.normal(0, 120, blk)
    if talk[s0]:
        f0 = 140 + 25 * np.sin(2 * math.pi * 3 * tt)
        env = 0.5 + 0.5 * np.sin(2 * math.pi * 4 * tt) ** 2
        x += env * (2500 * np.sin(2 * math.pi * f0 * tt) + 1200 * np.sin(2 * math.pi * 2 * f0 * tt) + 600 * np.sin(2 * math.pi * 3.1 * f0 * tt))
    R_(s0 / AUD_FS, b'A', struct.pack("<H", blk) + np.clip(x, -32768, 32767).astype("<i2").tobytes())

# Button: short press at "mark" events; app side commands
app = {"epochMs": APP_EPOCH_MS, "startPoint": None, "nodes": [], "marks": [], "timeSync": [], "pageIds": [f"floor-{i+1}" for i in range(NFLOORS)],
       "recording": {}, "linkDrops": []}
def control(tt, body): R_(tt, b'C', bytes([len(body)]) + body)
def link(tt, up, mtu=185): R_(tt, b'N', struct.pack("<BH", up, mtu))
link(0.5, 1)
R_(0.2, b'V', struct.pack("<HB", 4020, 0))
tok = 1
def sync(tt):
    global tok
    up = 0.012 + abs(rng.normal(0, 0.008)); down = 0.012 + abs(rng.normal(0, 0.008))
    control(tt + up, bytes([3]) + struct.pack("<I", tok))
    app["timeSync"].append({"token": tok, "sentMs": app_ms(tt), "receivedMs": app_ms(tt + up + down)})
    tok += 1
for k in range(6): sync(1.0 + 0.3 * k)
start_t = 4.0
control(start_t, bytes([1, 1]))                 # START, audio on
app["recording"]["startMs"] = app_ms(start_t)
px, py = B.to_pct(START[0] + rng.normal(0, START_OFF), START[1] + rng.normal(0, START_OFF))
app["startPoint"] = {"pageId": "floor-1", "xPct": round(px, 4), "yPct": round(py, 4), "atMs": app_ms(3.0)}
for ts in np.arange(30, DUR, 30): sync(ts)
# link drop on Floor 2 corridor
drop_t = next((tt for tt, z, x in zip(t, Z, X) if z > 3.9 and x < 30), 0.5 * DUR)
link(drop_t, 0); link(drop_t + 45, 1, 185)
app["linkDrops"].append({"fromMs": app_ms(drop_t), "toMs": app_ms(drop_t + 45)})
for ts in (drop_t + 45.5, drop_t + 45.8, drop_t + 46.1): sync(ts)
nid = 0
for e in events:
    tag = e["tag"]
    if tag.startswith("node"):
        other = tag.startswith("node_other_floor")
        fl = 0 if other else e["floor"]
        if other:
            x, y = getattr(B, "OTHER_FLOOR_NODE", (31.0, 18.5))     # the customer points at a panel downstairs: dropped on Floor 1's Page
        elif rng.random() < NODE_FAR:
            ang = rng.uniform(0, 2 * math.pi); far = rng.uniform(6, 10)   # dropped where the device will go, across the room
            x, y = min(B.W - 0.5, max(0.5, e["x"] + far * math.cos(ang))), min(B.H - 0.5, max(0.5, e["y"] + far * math.sin(ang)))
        else:
            x, y = e["x"] + rng.normal(0, 1.2), e["y"] + rng.normal(0, 1.2)
        px, py = B.to_pct(x, y)
        nid += 1
        app["nodes"].append({"id": f"node-{nid}", "label": tag.split(":", 1)[1], "pageId": app["pageIds"][fl],
                             "xPct": round(px, 4), "yPct": round(py, 4), "capturedAtMs": app_ms(e["t"]),
                             "openPageId": app["pageIds"][0 if other else e["floor"]]})
    if tag == "mark":
        R_(e["t"], b'K', b'\x01'); R_(e["t"] + 0.25, b'K', b'\x00')
        tx, ty = e["x"] + rng.normal(0, 0.4), e["y"] + rng.normal(0, 0.4)
        px, py = B.to_pct(tx, ty)
        app["marks"].append({"pageId": app["pageIds"][e["floor"]], "xPct": round(px, 4), "yPct": round(py, 4), "tapMs": app_ms(e["t"] + 3)})
stop_t = DUR - 2
control(stop_t, bytes([2]))
app["recording"]["stopMs"] = app_ms(stop_t)
R_(DUR + 4, b'C', bytes([1, 5]))   # GET_STATUS after stop
recs.append((int(dev_us(np.array([DUR + 6]))[0]), b'E', b''))
recs.sort(key=lambda r: r[0])
with open(os.path.join(OUT, "walk.bin"), "wb") as f:
    for tt, kind, body in recs: f.write(kind + struct.pack("<Q", tt) + body)

# ---------------- truth, plan ----------------
step = int(FS / 10)
truth = {"boot_s": BOOT, "drift": DRIFT, "appEpochMs": APP_EPOCH_MS,
         "path": [{"ms": round(app_ms(t[j]), 1), "x": round(X[j], 3), "y": round(Y[j], 3), "z": round(Z[j], 3),
                   "floor": int(FL[j])} for j in range(0, N, step)],
         "events": [{**e, "ms": app_ms(e["t"])} for e in events],
         "hardIron": hard_iron.tolist(), "gyroBiasDps": np.rad2deg(gyro_bias[0]).tolist()}
json.dump(truth, open(os.path.join(OUT, "truth.json"), "w"))
json.dump(app, open(os.path.join(OUT, "app.json"), "w"), indent=1)
plan = {"pxPerM": B.PX_PER_M, "pageW": B.PAGE_W, "pageH": B.PAGE_H, "originPx": B.ORIGIN_PX, "floorHeightM": B.FLOOR_HEIGHT,
        "floors": [{"pageId": f"floor-{i+1}", "name": f"Floor {i+1}", "level": i} for i in range(NFLOORS)],
        "walls": [list(w) for w in walls]}
if PLAN_ERROR:
    plan["walls"].append([19.4, 10.0, 20.6, 10.0])
json.dump(plan, open(os.path.join(OUT, "plan.json"), "w"))
for i in range(NFLOORS):
    open(os.path.join(OUT, f"floor-{i+1}.svg"), "w").write(B.plan_svg(f"Floor {i+1}"))
print("records", len(recs), "nodes", len(app["nodes"]), "marks", len(app["marks"]), "drop at", round(drop_t, 1))
