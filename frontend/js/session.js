// Guided workout session runtime (TRI-12).
// -------------------------------------------------------------------------
// Drives the pause-aware workout: a small state machine that walks the chosen
// drill order through ready → countdown → active → rest → summary, with
// pause/resume, finish-early confirmation, and a completion summary.
//
// Timers are pause-aware: the 1-second tick only advances while the session is
// running (not paused, no confirm dialog open), so paused time is excluded
// from the elapsed active/rest totals. Completion is guarded so a drill cannot
// be completed twice (timer reaching zero and the Complete button cannot both
// advance the session).
//
// The runtime owns its interval and notifies subscribers with a reason:
//   "tick"  — only a timer value changed (update the time display in place)
//   "phase" — structural change (re-render the view)

import { getDrill, configureDrill } from "./drills.js";
import { getPrefs } from "./prefs.js";
import { recordSession } from "./history.js";
import {
  reminderRotation,
  makeCue,
  TEN_SECONDS_CUE,
  speak,
  cancelSpeech,
  isSpeaking,
  PRIORITY,
  audioEnabled,
  speechSupported,
  toggleAudio,
} from "./feedback.js";
import {
    backendEnabled,
    getDrills,
    saveWorkout,
    startSession,
    updateSession
} from "./api.js";
import { openCamera, attachSession, endTracking, resetTracking, getTracking, cancelTracking } from "./tracking.js";


const DEMO_MULTIPLIER = 15; // demo speed so a review isn't a 4-minute wait

// Live-feedback cadence. The schedule (first reminder, gap between reminders)
// is in drill-seconds, so it scales with demo speed — but how long a tip stays
// readable and the minimum spacing between tips are in REAL seconds (timer
// ticks), so demo speed can never make tips flash past or talk over each other.
const REMINDER_FIRST = 20; // first reminder after 20s of active time
const REMINDER_GAP = 45; // minimum active-seconds between reminders
const PROMPT_TTL = 8; // real seconds a tip stays on screen (longer while still being spoken)
const MIN_TIP_SPACING = 8; // real seconds between the start of one tip and the next

// Pause / End-dialog announcements (so someone across the room notices an
// accidental pause). Spoken once when it happens, then a reminder every
// STILL_WAITING_EVERY real seconds, a few times at most.
const STILL_WAITING_EVERY = 30;
const MAX_PAUSE_REMINDERS = 4;
const MAX_CONFIRM_REMINDERS = 2;
const SAY_PAUSED = "Workout paused. Say resume, or tap Resume, to keep going.";
const SAY_STILL_PAUSED = "Your workout is still paused. Say resume to keep going.";
const SAY_RESUMED = "Resuming.";
const SAY_CONFIRM = "Do you want to end your workout? Say yes to end, or keep going to continue.";
const SAY_STILL_CONFIRM = "Still waiting. Say yes to end your workout, or keep going.";
const SAY_KEEP_GOING = "Okay, keep going.";
const TEN_AT = 10; // "ten seconds left" threshold
const REMINDER_LOCKOUT = 15; // no reminders inside the final seconds

const s = {
  activeRun: false, // is a session in progress (vs. idle)
  mode: "timer", // "timer" | "camera" (live tracking through the backend's vision engine, tracking.js)
  source: "custom",
  workout: [], // snapshot of the chosen drill order (names)
  config: {}, // snapshot of per-drill settings { name: { activeSeconds, restSeconds, targetCount } }
  index: 0,
  phase: "ready", // ready | countdown | active | rest | summary
  countdown: 3,
  activeRemaining: 0,
  restRemaining: 0,
  activeElapsed: 0, // accumulated, pause-excluded
  restElapsed: 0,
  currentActiveElapsed: 0, // active time on the current drill (for "partial")
  completedCount: 0, // drills fully completed
  skippedCount: 0, // drills the player chose to skip
  outcome: [], // per drill index: "completed" | "skipped" (unset = not finished)
  countdownFromRestAt: 0, // when a countdown began straight after rest (voice-skip guard)
  partial: false, // current drill partially done when ended early
  paused: false,
  confirmOpen: false,
  endedEarly: false,
  demo: false,

  // --- Live technique feedback (TRI-17) ---
  prompt: null, // current transient cue {kind, glyph, label, tone, text} or null
  promptTtl: 0, // active-seconds the current prompt stays visible
  announce: 0, // bumps whenever a prompt should be announced (SR live region)
  reminders: [], // per-drill reminder rotation
  reminderIndex: 0,
  nextReminderAt: REMINDER_FIRST, // active-elapsed threshold for the next reminder
  tenFired: false, // ten-seconds-left prompt fired for this drill
  ticksSincePrompt: MIN_TIP_SPACING, // real seconds since the last prompt appeared
  waitingTicks: 0, // real seconds spent paused / in the End dialog
  waitingReminders: 0, // "still paused" reminders spoken for this wait
  resumedAt: 0, // when the athlete last resumed (brief "go" flash on screen)
  audioOn: audioEnabled(), // spoken prompts on (and supported)
  audioSupported: speechSupported(),
};

let timer = null;
// Keep requests in order so finishing cannot overtake starting.
let backendSession = null;
let backendQueue = Promise.resolve();
let backendPaused = false;

function syncBackend(action) {
  backendQueue = backendQueue.then(action).catch(error => {
    console.error("StickSmart backend sync failed:", error);
  });
}

function startBackend(workout, config = {}) {
  if (!backendEnabled) return;
  const names = [...workout];
  syncBackend(() => createBackendSession(names, config).catch((error) => {
    // No backend session, so nothing to track against: don't leave the camera
    // open on "connecting to the tracker…".
    if (s.mode === "camera") cancelTracking();
    throw error;
  }));
}

// Saves the workout and starts its backend session (then the camera, if on).
async function createBackendSession(names, config) {
  backendSession = null;
  backendPaused = false;
  console.info("StickSmart: creating workout", names);
  const drills = await getDrills();
  const steps = names.map(name => {
    const local = configureDrill(getDrill(name), config[name]);
    const drill = drills.find(d => d.name === local?.name);
    if (!drill || !local) throw new Error("Unknown drill: " + name);
    return { drill_id: drill.drill_id, target_seconds: local.activeSeconds, target_reps: local.targetCount };
  });
  const saved = await saveWorkout("Training Workout", steps);
  console.info("StickSmart: workout saved", saved.workout_id);
  const session = await startSession(saved.workout_id);
  backendSession = session.session_id;
  console.info("StickSmart: session started", backendSession);
  if (s.mode === "camera") attachSession(backendSession, { running, cue: ingestTrackingEvent, step: () => running() && s.phase === "active" ? s.index + 1 : 0 });
}

function syncSession(action, body = null) {
  syncBackend(async () => {
    if (backendSession === null) return;
    if (action === "pause" && backendPaused) return;
    if (action === "resume" && !backendPaused) return;
    const result = await updateSession(backendSession, action, body);
    console.info("StickSmart: session " + action, result.session_id);
    if (action === "pause") backendPaused = true;
    if (action === "resume") backendPaused = false;
    if (action === "finish" || action === "abort") backendSession = null;
  });
}
const listeners = new Set();

export function subscribe(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

function notify(reason) {
  listeners.forEach((fn) => fn(reason));
}

// --- Interval ------------------------------------------------------------

function running() {
  return s.activeRun && !s.paused && !s.confirmOpen;
}

function startLoop() {
  if (timer) return;
  timer = setInterval(tick, 1000);
}

function stopLoop() {
  if (timer) clearInterval(timer);
  timer = null;
}

// A drill in the session with the player's review settings applied.
function drillAt(i) {
  return configureDrill(getDrill(s.workout[i]), s.config[s.workout[i]]);
}

function currentDrill() {
  return drillAt(s.index);
}

function tick() {
  if (!running()) {
    // Pause-aware: no time accrues while paused / confirming. But if nobody
    // reacts, remind them out loud every so often.
    stillWaitingReminder();
    return;
  }

  if (s.phase === "countdown") {
    s.countdown -= 1;
    if (s.countdown <= 0) {
      enterActive();
      notify("phase");
    } else {
      notify("tick");
    }
    return;
  }

  if (s.phase === "active") {
    const step = s.demo ? DEMO_MULTIPLIER : 1;
    const dec = Math.min(step, s.activeRemaining);
    const prevRemaining = s.activeRemaining;
    s.activeRemaining -= dec;
    s.activeElapsed += dec;
    s.currentActiveElapsed += dec;
    if (s.activeRemaining <= 0) {
      completeDrill();
      return;
    }
    // Live feedback: a changed prompt needs a coach re-render ("coach"),
    // otherwise only the timer readout moved ("tick").
    const changed = updateActiveFeedback(prevRemaining, dec);
    notify(changed ? "coach" : "tick");
    return;
  }

  if (s.phase === "rest") {
    const step = s.demo ? DEMO_MULTIPLIER : 1;
    const dec = Math.min(step, s.restRemaining);
    s.restRemaining -= dec;
    s.restElapsed += dec;
    if (s.restRemaining <= 0) {
      // Rest ran out: count down into the next drill, or wait on Ready if the
      // player turned "Automatically start next drill" off.
      continueNext({ auto: getPrefs().autoNext, fromRest: true });
    } else {
      notify("tick");
    }
    return;
  }
}

// --- Phase transitions ---------------------------------------------------

function enterActive() {
  const d = currentDrill();
  s.phase = "active";
  s.activeRemaining = d.activeSeconds;
  s.currentActiveElapsed = 0;
  // Reset per-drill live feedback and announce the start.
  s.reminders = reminderRotation(d, { camera: cameraTrackingOn() });
  s.reminderIndex = 0;
  s.nextReminderAt = REMINDER_FIRST;
  s.tenFired = false;
  s.prompt = null;
  s.promptTtl = 0;
  s.ticksSincePrompt = 0; // let "Go" be heard before the first tip
  speak(`${d.name}. Go.`, { priority: PRIORITY.key });
}

// --- Live technique feedback (TRI-17) ------------------------------------

// Show a cue and (if audio is on and the session is running) speak it. Pause
// silences prompts because the tick is gated by running(), so this is only
// ever reached while the session is actually running.
function setPrompt(cue, priority = PRIORITY.tip) {
  s.prompt = cue;
  s.promptTtl = PROMPT_TTL;
  s.ticksSincePrompt = 0;
  s.announce += 1; // signals the SR live region to re-announce
  speak(`${cue.label}. ${cue.text}`, { priority });
}

// Runs once per active tick (never while paused). Returns true when the visible
// prompt changed, so the caller knows to re-render the coach panel.
function updateActiveFeedback(prevRemaining, dec) {
  let changed = false;
  s.ticksSincePrompt += 1; // one tick = one real second

  // Expire the current tip back to the steady reminder — counted in real
  // seconds, and never while it is still being spoken.
  if (s.prompt) {
    s.promptTtl -= 1;
    if (s.promptTtl <= 0 && !isSpeaking()) {
      s.prompt = null;
      changed = true;
    }
  }

  // Ten-seconds-left prompt — fires once, on crossing into the final window.
  if (!s.tenFired && prevRemaining > TEN_AT && s.activeRemaining <= TEN_AT) {
    setPrompt(TEN_SECONDS_CUE, PRIORITY.key);
    s.tenFired = true;
    return true;
  }

  // Heads-up / posture reminder — rate-limited, and never in the final seconds
  // where it would collide with the ten-seconds prompt.
  if (
    s.activeRemaining > REMINDER_LOCKOUT &&
    s.activeElapsed >= s.nextReminderAt &&
    s.reminders.length &&
    s.ticksSincePrompt >= MIN_TIP_SPACING &&
    !isSpeaking() // wait until the previous tip has finished being spoken
  ) {
    setPrompt(s.reminders[s.reminderIndex % s.reminders.length]);
    s.reminderIndex += 1;
    s.nextReminderAt = s.activeElapsed + REMINDER_GAP;
    return true;
  }

  return changed;
}

// Integration seam for real computer-vision tracking (TRI-15). Timer-only mode
// never calls this, so measured positive/corrective cues are never faked; once
// TRI-15 emits events, routing them here surfaces live feedback with no change
// to the session views. `evt` is { kind: "positive"|"corrective"|..., text }.
export function ingestTrackingEvent(evt) {
  if (!running() || s.phase !== "active" || !evt || !evt.text) return;
  setPrompt(makeCue(evt.kind || "reminder", evt.text));
  notify("coach");
}

// Completing the current drill — guarded so it only fires once per drill.
function completeDrill() {
  if (s.phase !== "active") return;
  s.outcome[s.index] = "completed";
  s.completedCount = s.outcome.filter((o) => o === "completed").length;
  const isLast = s.index >= s.workout.length - 1;
  if (isLast) {
    finish(false);
    return;
  }
  const d = currentDrill();
  if (d.restSeconds > 0) {
    s.phase = "rest";
    s.restRemaining = d.restSeconds;
  } else {
    continueNext({ auto: getPrefs().autoNext });
    return;
  }
  notify("phase");
}

// Advance to the next drill. With `auto`, go straight into its three-second
// countdown; otherwise wait on the Ready screen for the player.
function continueNext({ auto = false, fromRest = false } = {}) {
  s.index += 1;
  if (s.index >= s.workout.length) {
    finish(false);
    return;
  }
  if (auto) {
    s.phase = "countdown";
    s.countdown = 3;
    s.countdownFromRestAt = fromRest ? Date.now() : 0;
  } else {
    s.phase = "ready";
  }
  notify("phase");
}

function finish(early) {
  if (!s.activeRun) return;
  s.endedEarly = early;
  // A drill with some active time that was not completed counts as partial.
  s.partial =
    early && s.phase === "active" && s.currentActiveElapsed > 0 && !s.outcome[s.index];
  s.phase = "summary";
  s.activeRun = false;
  s.paused = false;
  s.confirmOpen = false;
  s.prompt = null;
  cancelSpeech(); // never talk over the summary
  stopLoop();
  // Persist the real session metrics for Progress (TRI-23). Recorded once per
  // finished session, whether completed or ended early.
  recordSession({ ...s, statuses: s.workout.map((_, i) => statusAt(i)) });
  // Read the camera totals before finishing releases the engine.
  if (s.mode === "camera") syncBackend(endTracking);
  // Save the finished session to MySQL (local API mode only).
  syncSession(early ? "abort" : "finish", {
    completed_count: s.completedCount,
    partial: s.partial,
  });
  notify("phase");
}

// --- Public controls -----------------------------------------------------

export function beginSession({ workout, source, mode = "timer", config = {} }) {
  s.activeRun = true;
  s.mode = mode;
  s.source = source;
  s.workout = [...workout];
  s.config = JSON.parse(JSON.stringify(config || {}));
  s.index = 0;
  s.phase = "ready";
  s.countdown = 3;
  s.activeRemaining = 0;
  s.restRemaining = 0;
  s.activeElapsed = 0;
  s.restElapsed = 0;
  s.currentActiveElapsed = 0;
  s.completedCount = 0;
  s.skippedCount = 0;
  s.outcome = [];
  s.partial = false;
  s.paused = false;
  s.confirmOpen = false;
  s.endedEarly = false;
  s.prompt = null;
  s.promptTtl = 0;
  s.reminders = [];
  s.reminderIndex = 0;
  s.nextReminderAt = REMINDER_FIRST;
  s.tenFired = false;
  s.audioOn = audioEnabled();
  s.audioSupported = speechSupported();
  cancelSpeech();
  resetTracking();
  if (mode === "camera") openCamera(); // inside the tap, so the browser can ask for the camera
  startLoop();
  startBackend(s.workout, s.config);
  notify("phase");
}
  

export function startCountdown() {
  s.phase = "countdown";
  s.countdown = 3;
  s.paused = false;
  notify("phase");
}

// Skip the countdown and begin the active timer immediately.
export function startNow() {
  enterActive();
  notify("phase");
}

// While paused or in the End dialog, re-announce every STILL_WAITING_EVERY
// seconds (a few times) so an accidental pause doesn't go unnoticed.
function stillWaitingReminder() {
  if (!s.activeRun || (!s.paused && !s.confirmOpen)) return;
  s.waitingTicks += 1;
  const max = s.confirmOpen ? MAX_CONFIRM_REMINDERS : MAX_PAUSE_REMINDERS;
  if (s.waitingTicks % STILL_WAITING_EVERY === 0 && s.waitingReminders < max) {
    s.waitingReminders += 1;
    speak(s.confirmOpen ? SAY_STILL_CONFIRM : SAY_STILL_PAUSED, { priority: PRIORITY.key });
  }
}

function startWaiting() {
  s.waitingTicks = 0;
  s.waitingReminders = 0;
}

export function togglePause() {
  if (!s.activeRun || s.confirmOpen) return;
  s.paused = !s.paused;
  syncSession(s.paused ? "pause" : "resume");
  if (s.paused) {
    cancelSpeech(); // stop any tip mid-sentence…
    startWaiting();
    speak(SAY_PAUSED, { priority: PRIORITY.key }); // …and say clearly that we're paused
  } else {
    s.resumedAt = Date.now();
    s.prompt = null;
    speak(SAY_RESUMED, { priority: PRIORITY.key });
  }
  notify("phase");
}

// Mute / unmute spoken prompts (visual cues always remain). Persists.
export function toggleAudioPrompts() {
  s.audioOn = toggleAudio();
  notify("phase");
  return s.audioOn;
}

// "Complete Drill" button — same guarded path as the timer reaching zero.
export function completeNow() {
  if (s.phase !== "active") return;
  s.activeRemaining = 0;
  completeDrill();
}

// Skip the current drill (Ready, countdown, or mid-drill). It is recorded as
// "skipped" — never as completed — and any active time already spent on it
// still counts, because it really happened. The next drill follows straight
// away: its countdown starts (or, if skipped from Ready, its Ready screen).
// Skipping the last drill finishes the workout.
export function skipDrill() {
  if (!s.activeRun || s.confirmOpen) return;
  if (!["ready", "countdown", "active"].includes(s.phase)) return;
  const fromReady = s.phase === "ready";
  s.outcome[s.index] = "skipped";
  s.skippedCount = s.outcome.filter((o) => o === "skipped").length;
  s.paused = false;
  s.prompt = null;
  cancelSpeech(); // don't keep coaching a drill the player left
  if (s.index >= s.workout.length - 1) {
    s.phase = "skipped"; // not "active", so finish() doesn't mark it partial
    finish(false);
    return;
  }
  continueNext({ auto: !fromReady });
}

// Per-drill result for the summary: completed / skipped / partial / not started.
function statusAt(i) {
  if (s.outcome[i]) return s.outcome[i];
  if (s.partial && i === s.index) return "partial";
  return "not-started";
}

// Skip the rest period: the player chose to move on, so go into the next
// drill's countdown (TRI-5: "Skipping rest should also lead into a countdown").
export function skipRest() {
  if (s.phase !== "rest") return;
  s.paused = false; // moving on — don't land in a frozen countdown
  continueNext({ auto: true, fromRest: true });
}

export function openEndConfirm() {
  s.confirmOpen = true;
  if (!s.paused) syncSession("pause");
  cancelSpeech();
  startWaiting();
  speak(SAY_CONFIRM, { priority: PRIORITY.key });
  notify("phase");
}

export function keepGoing() {
  s.confirmOpen = false;
  if (s.paused) {
    startWaiting(); // back to the paused screen: restart its reminders
  } else {
    syncSession("resume");
    s.resumedAt = Date.now();
    speak(SAY_KEEP_GOING, { priority: PRIORITY.key });
  }
  notify("phase");
}

// The workout screens' camera switch: turn tracking on or off at any point
// before the summary. Turning it on must run inside the switch's tap, so the
// browser can ask for the camera. Returns whether camera tracking is now on.
export function setCameraMode(on) {
  if (!s.activeRun) return s.mode === "camera";
  if (on) {
    s.mode = "camera";
    openCamera();
    // Attaches as soon as the camera opens; before the backend session exists,
    // startBackend attaches it instead.
    if (backendSession !== null) attachSession(backendSession, { running, cue: ingestTrackingEvent, step: () => running() && s.phase === "active" ? s.index + 1 : 0 });
  } else if (s.mode === "camera") {
    s.mode = "timer";
    endTracking();
  }
  // The drill in progress switches reminders too (cameraTrackingOn).
  if (s.phase === "active") {
    s.reminders = reminderRotation(currentDrill(), { camera: on });
    s.reminderIndex = 0;
  }
  notify("phase");
  return on;
}

// On when camera mode is running (a failed camera counts as off).
export function cameraTrackingOn() {
  return s.mode === "camera" && getTracking().state !== "error";
}

export function confirmEnd() {
  finish(true);
}

export function toggleDemo() {
  s.demo = !s.demo;
  notify("phase");
}

// Tear down and leave the session (back to the training list).
export function resetSession() {
  if (s.activeRun) {
    // Ending the session releases its camera engine (backend abort).
    syncSession("abort", {
      completed_count: s.completedCount,
      partial: s.phase === "active" && s.currentActiveElapsed > 0
    });
  }
  s.activeRun = false;
  s.phase = "ready";
  s.prompt = null;
  cancelSpeech();
  stopLoop();
  if (s.mode === "camera") resetTracking();
}

export function isActive() {
  return s.activeRun || s.phase === "summary";
}

// Read-only snapshot for the views.
export function getState() {
  return {
    ...s,
    drill: s.workout.length ? currentDrill() : null,
    drills: s.workout.map((_, i) => drillAt(i)),
    statuses: s.workout.map((_, i) => statusAt(i)),
  };
}
