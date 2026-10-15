"""Small causal fusion falsification model; not a mobile positioning engine.

Input step distances, initial map heading and revisit candidates are supplied by
an upstream component. Their estimation from real sensors is NOT implemented.
"""
from dataclasses import dataclass, field
from math import cos, sin, log, hypot, isfinite
from copy import deepcopy


@dataclass(frozen=True)
class Event:
    t: float
    kind: str
    values: dict
    source: str
    native_time: float | None = None
    received_time: float | None = None


@dataclass
class State:
    t: float = -1.0
    x: float | None = None
    y: float | None = None
    heading: float | None = None
    position_variance: float = 1.0
    heading_variance: float = 0.0
    confirmed_floor: int | None = None
    estimated_floor: int | None = None
    relative_height: float | None = None
    page: str | None = None
    paused: bool = False
    unprojected_distance: float = 0.0
    diagnostics: list = field(default_factory=list)


class Fusion:
    """Explicit assumptions, forward-only updates, optional conservative gates.

    Scalar position variance and fixed 3m floor spacing are laboratory
    simplifications. Output uncertainty is NOT statistically calibrated.
    """
    def __init__(self, floor_height=3.0, use_revisits=True):
        if floor_height <= 0:
            raise ValueError('floor height must be positive')
        self.state = State()
        self.floor_height = floor_height
        self.use_revisits = use_revisits
        self.pressure0 = None
        self.pressure_floor = None
        self.last_pressure = None
        self.pressure_acquired_at = None
        self.pressure_received_at = None
        self.floor_candidate = None
        self.candidate_since = None
        self.anchors = {}
        self.links = set()
        self.last_motion_time = None

    def process(self, e):
        s = self.state
        if not isfinite(e.t) or e.t < s.t:
            raise ValueError('events require finite nondecreasing common-clock time')
        s.t = e.t
        v = e.values
        if e.kind == 'fix':
            for key in ['x', 'y', 'sigma']:
                if not isfinite(v[key]):
                    raise ValueError('fix values must be finite')
            if v['sigma'] <= 0:
                raise ValueError('fix uncertainty must be positive')
            # An explicit present-location confirmation is authoritative.
            # Its finite precision remains recorded; a sensor innovation gate
            # must not veto a deliberate human relocation after lost tracking.
            s.x, s.y = v['x'], v['y']
            s.position_variance = v['sigma'] ** 2
            if 'heading' in v:
                s.heading = v['heading']
                s.heading_variance = v.get('heading_sigma', 0.1) ** 2
            if 'floor' in v:
                s.confirmed_floor = s.estimated_floor = v['floor']
                # Only pressure acquired near this explicit floor fix can
                # bind height to that floor. Old readings may belong downstairs.
                fresh = (self.last_pressure is not None
                         and 0 <= e.t-self.pressure_acquired_at <= 3
                         and 0 <= e.t-self.pressure_received_at <= 3)
                self.pressure_floor = v['floor'] if fresh else None
                self.pressure0 = self.last_pressure if fresh else None
                s.relative_height = 0.0 if fresh else None
                if not fresh:
                    s.diagnostics.append('floor_fix_without_fresh_pressure')
                self.floor_candidate = self.candidate_since = None
            if 'id' in v:
                self.anchors[v['id']] = (s.x, s.y, s.position_variance, s.confirmed_floor)
        elif e.kind == 'gyro':
            if s.paused:
                return deepcopy(s)
            rate, dt = v['yaw_rate'], v['dt']
            if not isfinite(rate) or not isfinite(dt) or dt < 0:
                raise ValueError('invalid gyro increment')
            if s.heading is not None:
                s.heading += rate * dt
            s.heading_variance += (v.get('sigma_rate', 0.02) * dt) ** 2
        elif e.kind == 'step':
            if s.paused:
                return deepcopy(s)
            distance = v['distance']
            if not isfinite(distance) or distance < 0:
                raise ValueError('invalid distance')
            s.position_variance += v.get('sigma_distance', 0.2) ** 2 + distance ** 2 * s.heading_variance
            if s.heading is None or s.x is None:
                s.unprojected_distance += distance
                s.diagnostics.append('movement_without_map_heading_or_fix')
            else:
                s.x += distance * cos(s.heading)
                s.y += distance * sin(s.heading)
            self.last_motion_time = e.t
        elif e.kind == 'gap':
            duration = v['duration']
            if not isfinite(duration) or duration < 0:
                raise ValueError('invalid capture gap')
            s.position_variance += duration ** 2
            s.heading_variance += (0.05 * duration) ** 2
            s.diagnostics.append('capture_gap')
        elif e.kind == 'pressure':
            p = v['hpa']
            if not isfinite(p) or p <= 0:
                raise ValueError('invalid pressure')
            # t is the normalized causal receipt clock. A caller must normalize
            # acquisition clocks before providing age_s; native_time stays raw.
            age = v.get('age_s')
            if age is None:
                s.diagnostics.append('unknown_pressure_acquisition_age')
                return deepcopy(s)
            if not isfinite(age) or age < 0:
                raise ValueError('invalid pressure acquisition age')
            if age > 3:
                s.diagnostics.append('stale_pressure')
                return deepcopy(s)
            self.last_pressure = p
            self.pressure_received_at = e.t
            self.pressure_acquired_at = e.t-age
            if self.pressure0 is None:
                self.pressure0 = p
                # A later first reading does not recover the pressure at an
                # earlier floor confirmation. Require another explicit fix.
            if self.pressure_floor is None:
                s.estimated_floor = None
            s.relative_height = 8434.5 * log(self.pressure0 / p)
            delta = round(s.relative_height / self.floor_height)
            close = abs(s.relative_height - delta * self.floor_height) < 0.6
            if close and self.pressure_floor is not None:
                candidate = self.pressure_floor + delta
                if candidate != self.floor_candidate:
                    self.floor_candidate = candidate
                    self.candidate_since = e.t
                elif e.t - self.candidate_since >= 2:
                    s.estimated_floor = candidate
            else:
                self.floor_candidate = self.candidate_since = None
        elif e.kind == 'page_edit':
            s.page = v['page']
        elif e.kind == 'node':
            # Asset coordinates are content, not a current person observation.
            pass
        elif e.kind == 'page_link':
            self.links.add((v['from'], v['to'], v['side']))
        elif e.kind == 'pause':
            s.paused = True
        elif e.kind == 'resume':
            s.paused = False
            s.diagnostics.append('resume_needs_location_confirmation')
            s.position_variance += 25
        elif e.kind == 'radio_fix':
            if s.x is None:
                s.diagnostics.append('radio_without_registered_position')
                return deepcopy(s)
            if any(not isfinite(v[k]) for k in ['x', 'y', 'sigma']) or v['sigma'] <= 0:
                raise ValueError('invalid radio observation')
            r = v['sigma'] ** 2
            if hypot(v['x']-s.x, v['y']-s.y) > 3*(s.position_variance+r)**.5:
                s.diagnostics.append('radio_outlier_rejected')
            else:
                k = s.position_variance/(s.position_variance+r)
                s.x += k*(v['x']-s.x)
                s.y += k*(v['y']-s.y)
                s.position_variance *= 1-k
                s.diagnostics.append('radio_fix_fused')
        elif e.kind == 'revisit':
            self._revisit(v)
        else:
            s.diagnostics.append('unsupported_event:' + e.kind)
        return deepcopy(s)

    def _revisit(self, v):
        s = self.state
        if not self.use_revisits:
            s.diagnostics.append('revisits_disabled')
            return
        a = self.anchors.get(v.get('anchor_id'))
        if a is None or s.x is None:
            s.diagnostics.append('unknown_revisit_anchor')
            return
        # Scores are upstream candidate outputs, not learned here. The two
        # modalities do not establish independence or guarantee correctness.
        if v.get('magnetic_score', 0) < .95 or v.get('radio_score', 0) < .95:
            s.diagnostics.append('uncorroborated_revisit')
            return
        ax, ay, avar, floor = a
        if floor != s.estimated_floor:
            s.diagnostics.append('revisit_floor_conflict')
            return
        r = v.get('sigma', 2.0) ** 2 + avar
        residual = hypot(ax-s.x, ay-s.y)
        if residual > 3 * (s.position_variance + r) ** .5:
            s.diagnostics.append('revisit_spatial_conflict')
            return
        # Covariance intersection is conservative under unknown input
        # correlation *if* its constituent uncertainties are consistent.
        # Toy scalar variances are not calibrated, so this is not a proof.
        omega = .5
        precision = omega / s.position_variance + (1-omega) / r
        s.x = (omega*s.x/s.position_variance + (1-omega)*ax/r) / precision
        s.y = (omega*s.y/s.position_variance + (1-omega)*ay/r) / precision
        s.position_variance = 1 / precision
        s.diagnostics.append('candidate_revisit_fused')


def replay(events, **kwargs):
    engine = Fusion(**kwargs)
    return [engine.process(e) for e in events]
