// Live camera tracking — the browser half of Kem's vision engine (TT3computervision/).
// -------------------------------------------------------------------------
// The camera is opened in the browser; frames go to the backend, which runs
// them through the C++ engine (backend/tracking.py) and answers with a status
// (calibration, pose, puck, zone, head) and cues in feedback.js's vocabulary.
//
//   • Optional: offered only when the backend says the engine is built, and a
//     camera can't be opened → the workout carries on in timer-only mode.
//   • One frame in flight at a time, up to 10 a second, 640×480 JPEG.
//   • Frames are sent only while the session is running (not paused / in the
//     End dialog); nothing is recorded, only the measurements are kept.
//   • The camera is opened from the tap that starts the workout (browsers ask
//     for permission then) and handed to the backend session once it exists.

import {
  backendEnabled,
  getTrackingStatus,
  startTracking,
  stopTracking,
  sendTrackingFrame,
} from "./api.js";
import { speak, PRIORITY } from "./feedback.js";

// Up to 10 frames a second: the next frame goes FRAME_PERIOD_MS after the last
// one was sent (or at once if its answer took longer), one in flight at a time.
const FRAME_PERIOD_MS = 100;
const FRAME_W = 640;
const FRAME_H = 480;
const JPEG_QUALITY = 0.7;
const MAX_FAILURES = 5; // consecutive failed frames before tracking gives up
const SETUP_STEADY_MS = 1500; // a setup problem must last this long before it is spoken
const SETUP_REPEAT_MS = 15000; // and is said again this often while it lasts
const SAY_HEAD_REFERENCE = "Look straight at the camera and hold still for a moment.";
const SAY_READY = "You're all set — camera tracking is on.";
const SAY_BACK = "Tracking is back.";

let availability = null; // null = unknown, true / false once the backend answered
let availabilityCheck = null;
let onChange = () => {};

// Kemuel's live rep estimates (drill_tracking.py): shown and spoken during
// camera drills. ?reps=0 in the address turns them off. They are estimates
// from the camera, and nothing about reps is saved yet.
const SHOW_REPS = new URLSearchParams(location.search).get("reps") !== "0";

// Spoken milestones: every 10 loops / cycles, every 20 touches (Quick Hands
// is fast, so every 10 would talk over the drill).
const MILESTONE = { touches: 20 };
const MILESTONE_DEFAULT = 10;
let spokenReps = { step: 0, count: 0, goal: false };

const t = {
  state: "off", // off | starting | on | error
  message: "",
  status: null, // the backend's latest status for a frame
  overlay: null, // what the engine saw in that frame: skeleton, zone, puck, calibration checks
  totals: null, // what the engine measured, once tracking stopped
  reps: null, // this drill's live rep estimate: { step, count, target, unit, headUp, seconds, done }
};

let stream = null;
let video = null;
let canvas = null;
let overlayCanvas = null; // the skeleton drawn over the preview
let sessionId = null;
let shouldSend = () => false;
let currentStep = () => 0;
let onCue = () => {};
let loopTimer = null;
let failures = 0;
let restarted = false;
let generation = 0; // bumps on stop, so a late answer of an old run is ignored
let pendingAttach = null; // the backend session arrived while the camera was still opening
let setup = freshSetup(); // what the setup announcements last said (see announceSetup)

function freshSetup() {
  return { sentence: "", since: 0, spoken: "", spokenAt: 0, ready: false, wasReady: false };
}

export function onTrackingChange(fn) {
  onChange = fn;
}

function changed() {
  onChange();
}

export function getTracking() {
  return { ...t };
}

// Can this browser + backend do camera tracking? Cached; re-asked on demand.
export function trackingAvailable() {
  return availability;
}

export function checkTrackingAvailable() {
  if (!availabilityCheck) {
    const camera = !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia);
    availabilityCheck = (
      backendEnabled && camera ? getTrackingStatus().then((r) => !!r.available) : Promise.resolve(false)
    )
      .catch(() => false)
      .then((ok) => {
        availability = ok;
        changed();
        return ok;
      });
  }
  return availabilityCheck;
}

// Called from the tap that starts the workout.
export async function openCamera() {
  closeCamera();
  t.state = "starting";
  t.message = "Opening the camera…";
  t.status = null;
  t.totals = null;
  changed();
  const run = generation;
  let opened;
  try {
    opened = await navigator.mediaDevices.getUserMedia({
      video: { width: { ideal: FRAME_W }, height: { ideal: FRAME_H }, facingMode: "user" },
      audio: false,
    });
  } catch (error) {
    if (run !== generation) return false; // switched off while the browser was asking
    fail(
      error && error.name === "NotAllowedError"
        ? "Camera access was declined — this workout runs timer-only."
        : "No camera could be opened — this workout runs timer-only."
    );
    return false;
  }
  if (run !== generation) {
    // Switched off (or the workout ended) while the browser was asking.
    opened.getTracks().forEach((track) => track.stop());
    return false;
  }
  stream = opened;
  video = document.createElement("video");
  video.className = "camera-preview__video";
  video.muted = true;
  video.playsInline = true;
  video.setAttribute("aria-label", "Your camera");
  video.srcObject = stream;
  await video.play().catch(() => {});
  canvas = document.createElement("canvas");
  canvas.width = FRAME_W;
  canvas.height = FRAME_H;
  overlayCanvas = document.createElement("canvas");
  overlayCanvas.className = "camera-preview__overlay";
  overlayCanvas.width = FRAME_W;
  overlayCanvas.height = FRAME_H;
  overlayCanvas.setAttribute("aria-hidden", "true");
  t.message = "Camera on — connecting to the tracker…";
  changed();
  if (pendingAttach) {
    const { id, opts } = pendingAttach;
    pendingAttach = null;
    attachSession(id, opts);
  }
  return true;
}

// Once the backend session exists: start its engine and the frame loop.
export async function attachSession(id, { running, cue, step = () => 0 }) {
  if (!stream) {
    // Still waiting on the camera permission prompt: attach once it opens.
    if (t.state === "starting") pendingAttach = { id, opts: { running, cue, step } };
    return;
  }
  sessionId = id;
  shouldSend = running;
  currentStep = step;
  onCue = cue;
  failures = 0;
  restarted = false;
  const run = generation;
  try {
    await startTracking(id);
  } catch {
    if (run === generation) fail("The tracker couldn’t start — this workout runs timer-only.");
    return;
  }
  if (run !== generation) return;
  t.state = "on";
  t.reps = null;
  spokenReps = { step: 0, count: 0, goal: false };
  t.message = "Step back until your whole body is in view.";
  changed();
  loop(run);
}

function loop(run, sentAt = 0) {
  const wait = sentAt ? Math.max(0, FRAME_PERIOD_MS - (performance.now() - sentAt)) : FRAME_PERIOD_MS;
  loopTimer = setTimeout(() => sendFrame(run), wait);
}

// Say "10 loops down, 70 to go" as the estimate passes each milestone, and
// "goal reached" once. Head-Up Challenge is timed, so it has no rep count.
function announceReps(r) {
  if (r.target == null) return;
  if (spokenReps.step !== r.step) spokenReps = { step: r.step, count: 0, goal: false };
  const before = spokenReps.count;
  if (r.count <= before) return;
  spokenReps.count = r.count;
  if (r.done && !spokenReps.goal) {
    spokenReps.goal = true;
    onCue({ kind: "reps", text: `Goal reached: ${r.count} ${r.unit}. Great work!` });
    return;
  }
  if (spokenReps.goal) return; // the goal was the last call-out for this drill
  const every = MILESTONE[r.unit] || MILESTONE_DEFAULT;
  const mark = Math.floor(r.count / every) * every;
  if (mark > 0 && mark > before) {
    onCue({ kind: "reps", text: `${mark} ${r.unit} down, ${Math.max(0, r.target - mark)} to go.` });
  }
}

async function sendFrame(run) {
  if (run !== generation || t.state !== "on") return;
  if (!shouldSend() || !video || video.readyState < 2) {
    loop(run);
    return;
  }
  if (video.paused) {
    // Never send a frozen picture: restart the video and wait for it.
    video.play().catch(() => {});
    loop(run);
    return;
  }
  const sentAt = performance.now();
  canvas.getContext("2d").drawImage(video, 0, 0, FRAME_W, FRAME_H);
  const jpeg = await new Promise((resolve) => canvas.toBlob(resolve, "image/jpeg", JPEG_QUALITY));
  if (!jpeg || run !== generation) {
    if (run === generation) loop(run);
    return;
  }
  try {
    const step = SHOW_REPS ? currentStep() : 0;
    const result = await sendTrackingFrame(sessionId, jpeg, step);
    if (run !== generation) return;
    failures = 0;
    if (!result.skipped) {
      t.status = result.status;
      t.overlay = result.overlay || null;
      drawOverlay(t.overlay);
      const sentence = setupNeeds(t.overlay);
      t.message = sentence || statusMessage(result.status);
      const d = result.drill_tracking;
      if (d && step && step === currentStep()) {
        t.reps = {
          step,
          count: d.repetitions_completed,
          target: d.target_repetitions,
          unit: d.measurement_type,
          headUp: Math.floor(d.head_up_seconds || 0),
          seconds: d.target_seconds,
          done: !!d.set_completed,
        };
        announceReps(t.reps);
      }
      announceSetup(sentence, result.status);
      result.cues.forEach((c) => onCue(c));
      changed();
    }
  } catch (error) {
    if (run !== generation) return;
    // The backend restarted or dropped an idle engine: start it again, once.
    if (error.status === 404 && !restarted) {
      restarted = true;
      try {
        await startTracking(sessionId);
      } catch {
        /* counted as a failure below */
      }
    }
    failures += 1;
    if (failures >= MAX_FAILURES) {
      fail("Camera tracking stopped — the rest of this workout runs timer-only.");
      return;
    }
  }
  loop(run, sentAt);
}

// --- Spoken setup help ---------------------------------------------------------
// What stops tracking, said as one sentence: one problem on its own ("The room
// is too dark."), several joined ("The room is too dark and your whole body
// isn't in the frame."). The phrases come from the backend (tracking.py).

export function setupSentence(issues) {
  if (!issues || !issues.length) return "";
  const list =
    issues.length === 1
      ? issues[0]
      : issues.length === 2
        ? `${issues[0]} and ${issues[1]}`
        : `${issues.slice(0, -1).join(", ")}, and ${issues[issues.length - 1]}`;
  return list.charAt(0).toUpperCase() + list.slice(1) + ".";
}

// The problems first; once there are none, learning the head-up position.
function setupNeeds(o) {
  if (!o) return "";
  return setupSentence(o.issues) || (o.head_reference_needed ? SAY_HEAD_REFERENCE : "");
}

function announceSetup(sentence, status, now = Date.now()) {
  if (sentence !== setup.sentence) {
    setup.sentence = sentence;
    setup.since = now;
  }
  if (!sentence) {
    // Everything in place: say so once, and again after a problem was fixed.
    if (status && status.calibrated && !setup.ready) {
      setup.ready = true;
      setup.spoken = "";
      speak(setup.wasReady ? SAY_BACK : SAY_READY);
      setup.wasReady = true;
    }
    return;
  }
  if (now - setup.since < SETUP_STEADY_MS) return; // not a passing glitch
  if (sentence === setup.spoken && now - setup.spokenAt < SETUP_REPEAT_MS) return;
  setup.spoken = sentence;
  setup.spokenAt = now;
  setup.ready = false;
  speak(sentence, { priority: PRIORITY.tip });
}

function statusMessage(st) {
  if (!st) return "";
  if (!st.calibrated) return st.calibration_feedback || "Hold still while the tracker calibrates.";
  if (!st.pose_detected) return "Tracking · step into view";
  const puck = st.puck_detected ? "puck tracked" : "looking for the puck";
  const head =
    st.head_state === "down" ? "head down" : st.head_state === "up" ? "head up" : "face not in view";
  return `Tracking · ${puck} · ${head}`;
}

// The workout couldn't get a backend session: give up on the camera.
export function cancelTracking() {
  if (t.state === "starting" || t.state === "on") {
    fail("The tracker couldn’t start — this workout runs timer-only.");
  }
}

function fail(message) {
  const id = sessionId;
  closeCamera();
  t.state = "error";
  t.message = message;
  if (id !== null) stopTracking(id).catch(() => {});
  changed();
}

function closeCamera() {
  generation += 1;
  pendingAttach = null;
  setup = freshSetup();
  clearTimeout(loopTimer);
  loopTimer = null;
  if (stream) stream.getTracks().forEach((track) => track.stop());
  stream = null;
  if (video) video.remove();
  video = null;
  if (overlayCanvas) overlayCanvas.remove();
  overlayCanvas = null;
  sessionId = null;
}

// Workout over: turn the camera off and keep what the engine measured.
export async function endTracking() {
  const id = sessionId;
  const wasOn = t.state === "on";
  closeCamera();
  if (t.state !== "error") {
    t.state = "off";
    t.message = "";
  }
  changed();
  if (id === null || !wasOn) return;
  try {
    const result = await stopTracking(id);
    t.totals = result.totals;
    changed();
  } catch {
    /* the finish/abort call also releases the engine */
  }
}

// Forget the last workout's tracking (leaving the session screens).
export function resetTracking() {
  closeCamera();
  t.state = "off";
  t.message = "";
  t.status = null;
  t.overlay = null;
  t.totals = null;
}

// The session screens re-render as HTML; keep the one live <video> by moving
// it into the screen's camera slot after each render.
export function mountPreview(root) {
  const slot = root.querySelector('[data-bind="camera-video"]');
  if (slot && video && video.parentNode !== slot) slot.appendChild(video);
  // A browser pauses a video that leaves the page; a screen without the
  // preview would otherwise leave it frozen on its last picture.
  if (video && video.paused) video.play().catch(() => {});
  if (slot && overlayCanvas && overlayCanvas.parentNode !== slot) slot.appendChild(overlayCanvas);
}

// --- Skeleton overlay ---------------------------------------------------------
// The engine's 17 body points (COCO order names) joined into a skeleton, its
// training zone and the puck's box, drawn in the sent frame's pixels so they sit
// on the athlete in the preview. The face turns red while the head is down.

const BONES = [
  ["left_shoulder", "right_shoulder"], ["left_hip", "right_hip"],
  ["left_shoulder", "left_hip"], ["right_shoulder", "right_hip"],
  ["left_shoulder", "left_elbow"], ["left_elbow", "left_wrist"],
  ["right_shoulder", "right_elbow"], ["right_elbow", "right_wrist"],
  ["left_hip", "left_knee"], ["left_knee", "left_ankle"],
  ["right_hip", "right_knee"], ["right_knee", "right_ankle"],
  ["nose", "left_eye"], ["nose", "right_eye"], ["left_eye", "left_ear"], ["right_eye", "right_ear"],
];
const FACE = new Set(["nose", "left_eye", "right_eye", "left_ear", "right_ear"]);

function drawOverlay(o) {
  if (!overlayCanvas) return;
  const g = overlayCanvas.getContext("2d");
  g.clearRect(0, 0, FRAME_W, FRAME_H);
  if (!o) return;
  const sx = FRAME_W / (o.frame[0] || FRAME_W);
  const sy = FRAME_H / (o.frame[1] || FRAME_H);
  const at = ([x, y]) => [x * sx, y * sy];
  g.lineWidth = 3;

  const zone = (o.zone || []).filter(Boolean);
  if (zone.length > 2) {
    g.setLineDash([10, 8]);
    g.strokeStyle = "#4da3ff";
    g.beginPath();
    zone.forEach((p, i) => (i ? g.lineTo(...at(p)) : g.moveTo(...at(p))));
    g.closePath();
    g.stroke();
    g.setLineDash([]);
  }

  const k = o.keypoints || {};
  g.strokeStyle = "#7CFC9A";
  BONES.forEach(([a, b]) => {
    if (!k[a] || !k[b]) return;
    g.beginPath();
    g.moveTo(...at(k[a]));
    g.lineTo(...at(k[b]));
    g.stroke();
  });
  Object.entries(k).forEach(([name, p]) => {
    g.fillStyle = FACE.has(name) && o.head_down ? "#ff3b30" : "#ffffff";
    g.beginPath();
    g.arc(...at(p), FACE.has(name) ? 5 : 4, 0, Math.PI * 2);
    g.fill();
  });

  if (o.puck_box) {
    const [x, y, w, h] = o.puck_box;
    g.strokeStyle = "#ff9f1c";
    g.strokeRect(x * sx, y * sy, w * sx, h * sy);
  }
}
