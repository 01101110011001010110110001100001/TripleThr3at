"""Live camera tracking for a training session, on top of Kem's vision engine.

The C++ engine (TT3computervision/) is optional: when it has not been built on
this machine, or its models are missing, `status()` says so and the app stays in
timer-only mode. Nothing else in the backend depends on it.

One engine per session (it holds calibration and the puck's Kalman filter), kept
in memory, at most MAX_ENGINES at once; an engine nobody sent a frame to for
IDLE_SECONDS is dropped. The engine's raw measurements are turned into the
athlete-facing cues the frontend already knows (frontend/js/feedback.js), each
kind at most once every CUE_SPACING_SECONDS so the coach never nags. v1 speaks
only about the head (ZONE_CUES keeps the zone and puck cues off).
"""

from __future__ import annotations

import os
import sys
import threading
import time
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any, Callable, Optional

CV_DIR = Path(__file__).resolve().parent.parent / 'TT3computervision'
MAX_ENGINES = 4
IDLE_SECONDS = 120
CUE_SPACING_SECONDS = 8
MAX_FRAME_BYTES = 2 * 1024 * 1024
# v1 coaches on head-down only. The training-zone and puck cues work but haven't
# been checked with a real puck yet; True turns them on.
ZONE_CUES = False

_factory: Optional[Callable[[], Any]] = None
_unavailable_reason: Optional[str] = None


def _load_factory() -> None:
    """Import cv_engine once; remember why it failed instead of raising."""
    global _factory, _unavailable_reason
    if _factory is not None or _unavailable_reason is not None:
        return
    if str(CV_DIR) not in sys.path:
        sys.path.insert(0, str(CV_DIR))
    try:
        import cv_engine  # noqa: PLC0415 — optional native dependency
    except Exception as exc:  # ImportError, or a broken native build
        _unavailable_reason = f'Vision engine not built: {exc.__cause__ or exc}'
        return
    _factory = cv_engine.create_engine


def status() -> dict:
    _load_factory()
    if _factory is None:
        return {'available': False, 'reason': _unavailable_reason}
    return {'available': True, 'reason': None, 'active_sessions': len(_sessions)}


class TrackingUnavailable(Exception):
    pass


class TooManySessions(Exception):
    pass


@dataclass
class _Session:
    engine: Any
    token_hash: str
    lock: threading.Lock = field(default_factory=threading.Lock)
    last_frame_at: float = field(default_factory=time.monotonic)
    last_cue_at: dict = field(default_factory=dict)
    head_warning: bool = False
    player_outside: bool = False
    puck_outside: bool = False
    drill_sequence: int = 0
    drill_paused: bool = False
    frames: int = 0
    head_down_warnings: int = 0
    head_down_ms: int = 0  # finished head-down stretches
    head_down_episode_ms: int = 0  # the one in progress


_sessions: dict[int, _Session] = {}
_sessions_lock = threading.Lock()


def _drop_idle(now: float) -> None:
    for sid in [s for s, t in _sessions.items() if now - t.last_frame_at > IDLE_SECONDS]:
        del _sessions[sid]


def start(session_id: int, token_hash: str) -> dict:
    """Create (or reuse) the engine for a session the caller already owns."""
    _load_factory()
    if _factory is None:
        raise TrackingUnavailable(_unavailable_reason)
    with _sessions_lock:
        _drop_idle(time.monotonic())
        existing = _sessions.get(session_id)
        if existing:
            existing.token_hash = token_hash
            existing.last_frame_at = time.monotonic()
            return {'session_id': session_id, 'tracking': 'started'}
        if len(_sessions) >= MAX_ENGINES:
            raise TooManySessions()
    # Loading the models takes a moment: do it outside the global lock.
    try:
        engine = _factory()
    except Exception as exc:
        raise TrackingUnavailable(f'Vision engine failed to start: {exc}') from exc
    with _sessions_lock:
        _sessions.setdefault(session_id, _Session(engine=engine, token_hash=token_hash))
    return {'session_id': session_id, 'tracking': 'started'}


def owner(session_id: int) -> Optional[str]:
    tracked = _sessions.get(session_id)
    return tracked.token_hash if tracked else None


def stop(session_id: int) -> Optional[dict]:
    """Drop the session's engine and return what it measured, if it had one."""
    with _sessions_lock:
        tracked = _sessions.pop(session_id, None)
    if not tracked:
        return None
    return _totals(tracked)


def _totals(t: _Session) -> dict:
    return {
        'frames': t.frames,
        'head_down_warnings': t.head_down_warnings,
        'head_down_seconds': round((t.head_down_ms + t.head_down_episode_ms) / 1000, 1),
    }


# Print each frame's head reading (TT3_DEBUG_HEAD=1), for tuning the head-down threshold.
_DEBUG_HEAD = os.environ.get('TT3_DEBUG_HEAD') == '1'


def process(session_id: int, image: bytes, drill=None) -> dict:
    """Run one JPEG/PNG frame through the session's engine; return status + cues."""
    tracked = _sessions.get(session_id)
    if tracked is None:
        raise KeyError(session_id)
    # Frames of one session are processed one at a time; a frame that arrives
    # while the previous one is still running is dropped, not queued.
    if not tracked.lock.acquire(blocking=False):
        return {'skipped': True, 'status': None, 'cues': []}
    try:
        # Configure only on a new active workout step; calibration frames never count.
        if hasattr(tracked.engine, 'start_drill'):
            if drill and tracked.drill_sequence != drill['sequence_number']:
                tracked.engine.start_drill(drill['name'], drill['target_reps'], drill['target_seconds'])
                tracked.drill_sequence = drill['sequence_number']
                tracked.drill_paused = False
            if tracked.drill_sequence and tracked.drill_paused != (not bool(drill)):
                tracked.drill_paused = not bool(drill)
                tracked.engine.pause_drill(tracked.drill_paused)
        m = tracked.engine.process_encoded_frame(image)
        if _DEBUG_HEAD:
            head = m['head_tracking']
            delta = (head.get('pitch_delta') or {})
            ratio = (m['pose'].get('head_pitch_ratio') or {})
            print(f"head: state={head.get('state')} down={head.get('head_down')} "
                  f"ratio={ratio.get('value')} delta={delta.get('value')} "
                  f"ref={m['calibration'].get('head_calibrated')}", flush=True)
        tracked.frames += 1
        tracked.last_frame_at = time.monotonic()
        return {'skipped': False, 'status': _status(m), 'overlay': _overlay(m), 'cues': _cues(tracked, m), 'drill_tracking': m.get('drill_tracking') if drill else None}
    finally:
        tracked.lock.release()


def _value(measure: Optional[dict]):
    if not measure or not measure.get('available'):
        return None
    return measure.get('value')


def _status(m: dict) -> dict:
    calibration = m['calibration']
    head = m['head_tracking']
    return {
        'calibrated': calibration['calibrated'],
        'calibration_feedback': calibration.get('feedback') or '',
        'pose_detected': m['pose']['detected'],
        'puck_detected': m['puck']['detected'],
        'puck_tracking_state': m['puck']['tracking_state'],
        'zone_status': m['zone']['status'],
        'head_state': head['state'],
        'processing_ms': round(m['performance']['total_processing_ms'], 1),
    }


def _point(p: Optional[dict]):
    return [round(p['x'], 1), round(p['y'], 1)] if p else None


def _overlay(m: dict) -> dict:
    """What the engine saw, in frame pixels, for the preview's skeleton."""
    calibration = m['calibration']
    head = m['head_tracking']
    box = m['puck'].get('bounding_box')
    delta = head.get('pitch_delta') or {}
    return {
        'frame': [m.get('frame_width'), m.get('frame_height')],
        'keypoints': {name: _point(k.get('position')) for name, k in m['pose'].get('keypoints', {}).items() if k.get('visible')},
        'zone': [_point(c) for c in m['zone'].get('corners', [])],
        'puck_box': [round(box['x'], 1), round(box['y'], 1), round(box['width'], 1), round(box['height'], 1)] if box else None,
        'checks': {
            'full_body_visible': calibration.get('full_body_visible', False),
            'sufficient_floor_space': calibration.get('sufficient_floor_space', False),
            'lighting_acceptable': calibration.get('lighting_acceptable', False),
            'head_reference': calibration.get('head_calibrated', False),
        },
        'issues': _setup_issues(m),
        'head_reference_needed': not calibration.get('head_calibrated', False),
        'head_down': head.get('head_down'),
        'head_pitch_delta': round(delta['value'], 3) if delta.get('available') else None,
    }


def _setup_issues(m: dict) -> list:
    """What stops tracking right now, as phrases the frontend joins into one sentence."""
    calibration = m['calibration']
    issues = []
    if not calibration.get('lighting_acceptable', True):
        bright = (calibration.get('average_brightness') or 0) > 128
        issues.append('the room is too bright' if bright else 'the room is too dark')
    if not m['pose']['detected']:
        return issues + ["I can't see you"]  # body and floor checks follow from this one
    if not calibration.get('full_body_visible', False):
        issues.append("your whole body isn't in the frame")
    elif not calibration.get('sufficient_floor_space', False):
        issues.append("the camera can't see enough floor below your feet")
    feedback = calibration.get('feedback') or ''
    if feedback.startswith('Move closer'):
        issues.append("you're too far from the camera")
    elif feedback.startswith('Move farther'):
        issues.append("you're too close to the camera")
    return issues


def _cue(t: _Session, kind: str, key: str, text: str, out: list) -> bool:
    """Add a cue unless the same kind was given within CUE_SPACING_SECONDS."""
    now = time.monotonic()
    if now - t.last_cue_at.get(key, -CUE_SPACING_SECONDS) < CUE_SPACING_SECONDS:
        return False
    t.last_cue_at[key] = now
    out.append({'kind': kind, 'text': text})
    return True


def _cues(t: _Session, m: dict) -> list:
    """Cues on a change of state only: a measurement that stays bad is not repeated."""
    cues: list = []
    if not m['calibration']['calibrated']:
        return cues  # the status line shows the calibration feedback instead

    head = m['head_tracking']
    warning = bool(head.get('available') and head.get('warning_active'))
    if warning and not t.head_warning:
        # Counted as the athlete hears it: a face lost for a moment mid head-down
        # comes back as a new warning, which the cue spacing keeps silent.
        if _cue(t, 'corrective', 'head', 'Head up — eyes forward, not down at the puck.', cues):
            t.head_down_warnings += 1
    elif t.head_warning and not warning and head.get('head_down') is False:
        _cue(t, 'positive', 'head_ok', 'Good — eyes up.', cues)
    t.head_warning = warning
    # The engine times the current head-down stretch; add it up once it ends.
    if head.get('head_down'):
        t.head_down_episode_ms = int(head.get('head_down_duration_ms') or 0)
    else:
        t.head_down_ms += t.head_down_episode_ms
        t.head_down_episode_ms = 0

    if not ZONE_CUES:
        return cues

    zone = m['zone']
    player_outside = _value(zone.get('player_inside')) is False
    if player_outside and not t.player_outside:
        _cue(t, 'corrective', 'player_zone', 'Step back into your training zone.', cues)
    t.player_outside = player_outside

    puck_outside = _value(zone.get('puck_inside')) is False
    if puck_outside and not t.puck_outside:
        _cue(t, 'corrective', 'puck_zone', 'Keep the puck inside your training zone.', cues)
    t.puck_outside = puck_outside
    return cues
