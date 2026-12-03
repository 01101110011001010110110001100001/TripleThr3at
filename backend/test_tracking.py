# Unit tests of backend/tracking.py with a fake engine: no native build, no MySQL.
import pytest

from backend import tracking


def measurements(detected=True, calibrated=True, warning=False, head_down=False, down_ms=0, player_inside=True, puck_inside=True):
    known = lambda v: {'available': True, 'confidence': 0.9, 'value': v}
    return {
        'frame_width': 640, 'frame_height': 480,
        'calibration': {'calibrated': calibrated, 'feedback': 'Step back' if not calibrated else '',
                        'full_body_visible': True, 'sufficient_floor_space': calibrated,
                        'lighting_acceptable': True, 'head_calibrated': False},
        'pose': {'detected': detected, 'keypoints': {
            'nose': {'visible': True, 'position': {'x': 320.04, 'y': 100.0}},
            'left_ankle': {'visible': False, 'position': None}}},
        'puck': {'detected': True, 'tracking_state': 'tracking', 'bounding_box': {'x': 10, 'y': 20, 'width': 8, 'height': 6}},
        'zone': {'status': 'ok', 'corners': [{'x': 0, 'y': 400}, {'x': 640, 'y': 400}],
                 'player_inside': known(player_inside), 'puck_inside': known(puck_inside)},
        'head_tracking': {'available': True, 'warning_active': warning, 'head_down': head_down,
                          'head_down_duration_ms': down_ms, 'state': 'down' if head_down else 'up'},
        'performance': {'total_processing_ms': 30.0},
    }


class FakeEngine:
    def __init__(self):
        self.next = measurements()

    def process_encoded_frame(self, image):
        return self.next


@pytest.fixture
def engine(monkeypatch):
    fake = FakeEngine()
    monkeypatch.setattr(tracking, '_factory', lambda: fake)
    monkeypatch.setattr(tracking, '_unavailable_reason', None)
    monkeypatch.setattr(tracking, '_sessions', {})
    tracking.start(1, 'hash')
    return fake


def test_unavailable_without_the_native_build(monkeypatch):
    monkeypatch.setattr(tracking, '_factory', None)
    monkeypatch.setattr(tracking, '_unavailable_reason', 'Vision engine not built: no module')
    assert tracking.status() == {'available': False, 'reason': 'Vision engine not built: no module'}
    with pytest.raises(tracking.TrackingUnavailable):
        tracking.start(1, 'hash')


def test_head_down_is_one_cue_until_the_head_comes_up(engine, monkeypatch):
    clock = [100.0]
    monkeypatch.setattr(tracking.time, 'monotonic', lambda: clock[0])
    engine.next = measurements(warning=True, head_down=True, down_ms=1500)
    assert tracking.process(1, b'jpeg')['cues'] == [{'kind': 'corrective', 'text': 'Head up — eyes forward, not down at the puck.'}]
    engine.next = measurements(warning=True, head_down=True, down_ms=2000)
    assert tracking.process(1, b'jpeg')['cues'] == []  # still down: not repeated
    clock[0] += 1
    engine.next = measurements()
    assert tracking.process(1, b'jpeg')['cues'] == [{'kind': 'positive', 'text': 'Good — eyes up.'}]
    clock[0] += 1
    engine.next = measurements(warning=True, head_down=True, down_ms=500)
    assert tracking.process(1, b'jpeg')['cues'] == []  # within CUE_SPACING_SECONDS of the last one
    assert tracking.stop(1) == {'frames': 4, 'head_down_warnings': 1, 'head_down_seconds': 2.5}  # the silent one isn't counted


def test_v1_gives_no_zone_or_puck_cues(engine):
    engine.next = measurements(player_inside=False, puck_inside=False)
    assert tracking.process(1, b'jpeg')['cues'] == []


def test_zone_cues_and_no_cues_before_calibration(engine, monkeypatch):
    monkeypatch.setattr(tracking, 'ZONE_CUES', True)
    engine.next = measurements(calibrated=False, warning=True, player_inside=False)
    result = tracking.process(1, b'jpeg')
    assert result['cues'] == [] and result['status']['calibration_feedback'] == 'Step back'
    engine.next = measurements(player_inside=False, puck_inside=False)
    assert [c['text'] for c in tracking.process(1, b'jpeg')['cues']] == [
        'Step back into your training zone.', 'Keep the puck inside your training zone.']


def test_overlay_has_what_the_engine_saw(engine):
    overlay = tracking.process(1, b'jpeg')['overlay']
    assert overlay['keypoints'] == {'nose': [320.0, 100.0]}  # invisible points left out
    assert overlay['zone'] == [[0, 400], [640, 400]] and overlay['puck_box'] == [10, 20, 8, 6]
    assert overlay['checks']['head_reference'] is False and overlay['frame'] == [640, 480]


def test_setup_issues_one_phrase_per_problem(engine):
    m = measurements(calibrated=False)
    m['calibration'].update(full_body_visible=False, lighting_acceptable=False, average_brightness=20)
    engine.next = m
    assert tracking.process(1, b'jpeg')['overlay']['issues'] == [
        'the room is too dark', "your whole body isn't in the frame"]
    m = measurements(detected=False, calibrated=False)
    m['calibration'].update(full_body_visible=False)
    engine.next = m
    assert tracking.process(1, b'jpeg')['overlay']['issues'] == ["I can't see you"]
    m = measurements(calibrated=False)
    m['calibration'].update(sufficient_floor_space=True, feedback='Move closer to the camera')
    engine.next = m
    assert tracking.process(1, b'jpeg')['overlay']['issues'] == ["you're too far from the camera"]
    engine.next = measurements()
    overlay = tracking.process(1, b'jpeg')['overlay']
    assert overlay['issues'] == [] and overlay['head_reference_needed'] is True


def test_a_frame_while_one_is_running_is_dropped(engine):
    tracking._sessions[1].lock.acquire()
    assert tracking.process(1, b'jpeg') == {'skipped': True, 'status': None, 'cues': []}
    tracking._sessions[1].lock.release()


def test_unknown_session_and_stop(engine):
    with pytest.raises(KeyError):
        tracking.process(2, b'jpeg')
    assert tracking.stop(2) is None
    assert tracking.stop(1)['frames'] == 0
    assert tracking.owner(1) is None


def test_at_most_max_engines(engine, monkeypatch):
    monkeypatch.setattr(tracking, 'MAX_ENGINES', 1)
    with pytest.raises(tracking.TooManySessions):
        tracking.start(2, 'other')
    assert tracking.start(1, 'hash')['tracking'] == 'started'  # the same session again is fine
