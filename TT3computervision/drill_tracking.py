"""Session-local movement estimates from confirmed CV measurements only."""
import math

DRILLS = {'Figure Eight Control': ('loops', 80), 'Edgework Circuit': ('lateral cycles', 24), 'Quick Hands Ladder': ('touches', 120), 'Head-Up Challenge': ('time', None)}


def value(m):
    return m.get('value') if m.get('available') and (m.get('confidence') or 0) >= .5 else None


class DrillTracker:
    def __init__(self, drill, target_reps=None, target_seconds=240):
        self.unit, default = DRILLS[drill]
        self.drill = drill
        self.target = default if target_reps is None else target_reps
        if self.unit == 'time':
            self.target = None
        if self.target is not None and (not isinstance(self.target, int) or self.target <= 0):
            raise ValueError('target_reps must be a positive integer')
        if not math.isfinite(target_seconds) or target_seconds <= 0:
            raise ValueError('target_seconds must be positive')
        self.seconds = target_seconds
        self.count = 0
        self.good_time = 0.0
        self.active_time = 0.0
        self.last = None
        self.size = None
        self.paused = False
        self.last_valid = None
        self.max_gap = 1.5  # seconds; tolerate short camera interruptions
        self.clear_motion()

    def clear_motion(self):
        self.anchor = None
        self.side = 0
        self.legs = 0
        self.path = []
        self.previous = None
        self.good_previous = False
        self.direction = 0
        self.extreme = None

    def pause(self, paused=True):
        self.paused = paused
        self.last = None
        self.last_valid = None
        self.clear_motion()

    def snapshot(self, available=False, event=False):
        complete = self.good_time >= self.seconds if self.target is None else self.count >= self.target
        return dict(drill=self.drill, measurement_type=self.unit, available=available,
                    repetitions_completed=self.count if self.target is not None else None,
                    target_repetitions=self.target, target_seconds=self.seconds,
                    active_seconds=round(self.active_time, 3), head_up_seconds=round(self.good_time, 3),
                    repetition_detected=event, set_completed=complete,
                    time_limit_reached=self.active_time >= self.seconds,
                    detection_source='cv_movement_estimate', paused=self.paused)

    def update(self, m):
        if self.paused or self.snapshot()['set_completed'] or self.active_time >= self.seconds:
            return self.snapshot()
        t = m['timestamp_ms'] / 1000
        size = (m['frame_width'], m['frame_height'])
        dt = 0 if self.last is None else t - self.last
        if size != self.size or not 0 < dt <= self.max_gap:
            self.clear_motion()
            self.last_valid = None
            dt = 0
        self.last, self.size = t, size
        cal, pose, puck = m['calibration'], m['pose'], m['puck']
        h = cal.get('reference_body_height') or 0
        p = value(puck['position']) if puck['detected'] and puck['tracking_state'] == 'detected' else None
        body = value(pose['body_center'])
        # Puck-only drills do not need a continuously visible body center.
        body_required = self.unit == 'lateral cycles'
        valid = (cal['calibrated'] and cal['lighting_acceptable'] and h > 0
                 and p and (not body_required or (pose['detected'] and body)))
        if not valid:
            # Never count predicted positions or time across missing observations.
            self.previous = None
            self.good_previous = False
            if (self.unit != 'touches' or self.last_valid is None
                    or t - self.last_valid > self.max_gap):
                self.clear_motion()
                self.last_valid = None
            return self.snapshot()
        if self.last_valid is None or t - self.last_valid > self.max_gap:
            self.clear_motion()
        # Do not infer a reversal across an unobserved interval: reacquire
        # a confirmed position, retaining the direction only for a short gap.
        # Use tolerance for floating point timestamps.
        reacquired = self.last_valid is not None and abs(self.last_valid - (t - dt)) > 1e-6
        if reacquired and self.unit == 'touches':
            self.extreme = p['x']/h
        if self.last_valid is not None and not reacquired:
            self.active_time += dt
        self.last_valid = t
        # Coordinates in body-height units; no predicted puck positions count.
        x, y = p['x']/h, p['y']/h
        bx = body['x']/h if body else None
        event = False
        if self.unit == 'time':
            head = m['head_tracking']
            good = head['available'] and head['calibrated'] and head['head_down'] is False and (head.get('confidence') or 0) >= .5
            # Require observed puck movement, not merely a stationary visible puck.
            moving = self.previous is not None and math.dist((x,y), self.previous) >= .005
            valid = good and moving
            if valid and self.good_previous:
                self.good_time += dt
            self.good_previous = valid
            self.previous = (x,y)
        elif self.unit == 'touches':
            # A qualifying reversal is a proxy for a stick touch, not contact detection.
            if self.extreme is None:
                self.extreme = x
            elif self.direction == 0:
                if abs(x-self.extreme) >= .06:
                    self.direction = 1 if x > self.extreme else -1
                    self.extreme = x
            elif self.direction*(x-self.extreme) > 0:
                self.extreme = x
            elif self.direction*(self.extreme-x) >= .06:
                event = True
                self.direction *= -1
                self.extreme = x
        elif self.unit == 'lateral cycles':
            # Starting station -> opposite station -> starting station.
            if self.anchor is None:
                self.anchor = bx
            offset = bx-self.anchor
            if abs(x-bx) > .65:
                self.clear_motion()
                return self.snapshot()
            if self.side == 0 and abs(offset) >= .30:
                self.side = 1 if offset > 0 else -1
            elif self.side and abs(offset) <= .06:
                event = True
                self.side = 0
        else:
            # Figure-eight proxy: two closed lobes on opposite sides of a fixed crossing,
            # with opposite signed areas. Physical marker clearance is not observable.
            if self.anchor is None:
                self.anchor = (x,y)
            dx, dy = x-self.anchor[0], y-self.anchor[1]
            if not self.path:
                self.path = [(0.,0.)]
            self.path.append((dx,dy))
            if len(self.path) > 180:
                self.clear_motion()
                return self.snapshot()
            xs, ys = zip(*self.path)
            if len(xs) >= 6 and math.hypot(dx,dy) <= .045 and max(xs)-min(xs) >= .12 and max(ys)-min(ys) >= .07:
                area = sum(a[0]*b[1]-b[0]*a[1] for a,b in zip(self.path,self.path[1:]))/2
                side = 1 if max(xs) >= .12 and min(xs) >= -.06 else -1 if min(xs) <= -.12 and max(xs) <= .06 else 0
                if side and abs(area) >= .004:
                    sign = 1 if area > 0 else -1
                    event = self.side == -side and self.direction == -sign
                    self.side, self.direction = (0,0) if event else (side,sign)
                else:
                    self.side = self.direction = 0
                self.path = [(0.,0.)]
        if event:
            self.count += 1
        return self.snapshot(True, event)
