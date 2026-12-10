// Live technique feedback — cue vocabulary + audio prompts (TRI-17).
// -------------------------------------------------------------------------
// The guided session (TRI-12) runs in **timer-only** mode: real computer-vision
// tracking (TRI-15) is not wired in yet. This module is the single place the UI
// turns *tracking events* into athlete-facing cues, so when TRI-15 lands the
// session screens need no change — they already render whatever cue the engine
// produces (see `session.js` → `ingestTrackingEvent`).
//
// Until tracking exists, the session emits **time-based** heads-up / posture
// reminders and the ten-seconds-left prompt, and it is honest that nothing is
// being measured from a camera. Design rules enforced here:
//   • Every cue carries a non-colour glyph + a text label — never colour alone.
//   • Audio is an optional enhancement: it can be muted and the preference
//     persists; it is silenced while the session is paused (session.js).
//   • Positive / corrective cues are only produced from real tracking events,
//     so timer-only mode never fakes measured feedback.

const AUDIO_KEY = "ss_feedback_audio";

// --- Speech debug log (?debug) ---------------------------------------------
// Open the site with ?debug (e.g. …/TripleThr3at/?debug#/home) to show an
// on-screen log of what happens to every spoken prompt and the microphone.
// ?debug=off turns it off again. Used to diagnose phones we can't test here.
const DEBUG_KEY = "ss_debug";
let debugOn = false;
try {
  const q = new URLSearchParams(location.search).get("debug");
  if (q === "off") localStorage.removeItem(DEBUG_KEY);
  else if (q !== null) localStorage.setItem(DEBUG_KEY, "1");
  debugOn = localStorage.getItem(DEBUG_KEY) === "1";
} catch {
  /* no storage / no location (tests) */
}
const debugLines = [];
let debugListener = null;
export function debugEnabled() {
  return debugOn;
}
export function onDebugLog(fn) {
  debugListener = fn;
}
export function dlog(msg) {
  if (!debugOn) return;
  const t = new Date();
  const stamp = `${t.getMinutes()}:${String(t.getSeconds()).padStart(2, "0")}.${String(t.getMilliseconds()).padStart(3, "0").slice(0, 1)}`;
  debugLines.push(`${stamp} ${msg}`);
  if (debugLines.length > 14) debugLines.shift();
  if (debugListener) debugListener(debugLines);
}

// Cue kinds → accessible glyph + spoken label + tone class (for CSS only).
// Glyphs are monochrome Unicode that render without relying on colour.
export const CUE = {
  positive: { glyph: "✓", label: "Good", tone: "good" },
  corrective: { glyph: "△", label: "Adjust", tone: "warn" },
  heads_up: { glyph: "⊙", label: "Heads up", tone: "info" },
  reminder: { glyph: "ⓘ", label: "Reminder", tone: "info" },
  time: { glyph: "◷", label: "Time", tone: "time" },
  reps: { glyph: "#", label: "Reps", tone: "good" },
  unavailable: { glyph: "⊘", label: "Tracking", tone: "muted" },
};

// Build a full cue object {kind, glyph, label, tone, text} from a kind + text.
export function makeCue(kind, text) {
  const meta = CUE[kind] || CUE.reminder;
  return { kind, glyph: meta.glyph, label: meta.label, tone: meta.tone, text };
}

// The ten-seconds-left prompt (same for every drill).
export const TEN_SECONDS_CUE = makeCue("time", "Ten seconds left — strong finish.");

// Per-drill reminder rotation: heads-up, the drill's own technique cue, posture.
// Time-based reminders only — honestly framed as reminders, not measurements.
// With camera tracking the coach speaks only about what the camera measured
// (v1: head-down), so a timed tip in the same voice would pass for tracking.
// The camera rotation is empty; the drill's tip stays on screen, unspoken.
export function reminderRotation(drill, { camera = false } = {}) {
  if (camera) return [];
  return [
    makeCue("heads_up", "Eyes up — look forward, not down at the puck."),
    makeCue("reminder", (drill && drill.cue) || "Keep your technique clean and controlled."),
    makeCue("heads_up", "Stay low — chest up, knees soft, weight balanced."),
  ];
}

// --- Audio (Web Speech API, capability-honest) ---------------------------

let audioOn = loadAudioPref();

function loadAudioPref() {
  try {
    // Default ON; a stored "off" mutes it. Guarded for private-mode throws.
    return localStorage.getItem(AUDIO_KEY) !== "off";
  } catch {
    return true;
  }
}

// Is spoken audio even possible in this browser? Shown honestly in the UI.
export function speechSupported() {
  return typeof window !== "undefined" && "speechSynthesis" in window;
}

export function audioEnabled() {
  return audioOn && speechSupported();
}

export function setAudio(on) {
  audioOn = !!on;
  try {
    localStorage.setItem(AUDIO_KEY, audioOn ? "on" : "off");
  } catch {
    /* persistence is best-effort */
  }
  if (!audioOn) cancelSpeech();
  return audioEnabled();
}

export function toggleAudio() {
  return setAudio(!audioOn);
}

// --- Speech queue ----------------------------------------------------------
// A prompt is never cut off by the next one. While one is being spoken, at
// most ONE more waits; a newer prompt replaces a waiting one of the same or
// lower priority (so stale tips are dropped instead of piling up), and a
// high-priority prompt ("Go", "ten seconds left") is never replaced by a tip.
// Only pause / mute / leaving the session stops speech mid-sentence.

export const PRIORITY = { tip: 1, key: 2 };

// iPhone/iPad Safari only lets a page speak once speech has been started from
// a tap. Our prompts are spoken from timers, so the first tap in the training
// flow "unlocks" speech with a silent utterance (see unlockSpeech / app.js).
let unlocked = false;
// Hands-free voice (voice.js) can hook into speech: on iPhone/iPad it pauses
// the microphone before the coach speaks and restarts it afterwards, because
// iOS can't listen and talk at the same time. beforeSpeak() returns true when
// it paused the mic, so speech waits a moment for iOS to switch audio over.
let hooks = {};
export function setSpeechHooks(h) {
  hooks = h || {};
}

// If that restart isn't allowed on a phone, voice.js falls back to showing
// tips without speaking them (visual cues remain).
let suppressed = false;
export function setSpeechSuppressed(on) {
  suppressed = !!on;
  if (suppressed) cancelSpeech();
}
export function speechSuppressed() {
  return suppressed;
}

// iOS Safari can drop an utterance spoken immediately after cancel().
let lastCancelAt = 0;
const AFTER_CANCEL_MS = 250;

let current = null; // utterance being spoken
let pending = null; // { text, priority } waiting for the current one to finish
let watchdog = null;

// What the coach said recently, so hands-free voice control (voice.js) can tell
// the coach's own voice apart from the athlete's commands. Recognition results
// arrive a moment after the audio, so finished prompts are kept briefly.
const RECENT_MS = 3000;
let recent = []; // [{ text, endedAt }]

function noteEnded(text) {
  const now = Date.now();
  recent = recent.filter((r) => now - r.endedAt < RECENT_MS);
  recent.push({ text, endedAt: now });
}

// Is the coach speaking (or about to) right now?
export function coachSpeakingNow() {
  return !!current || !!pending;
}

// Text the coach is saying, has queued, or said in the last few seconds.
export function recentCoachSpeech() {
  const now = Date.now();
  return [current && current.text, pending && pending.text]
    .concat(recent.filter((r) => now - r.endedAt < RECENT_MS).map((r) => r.text))
    .filter(Boolean)
    .join(" ");
}

// Is something being spoken or waiting? Used to pace new tips (session.js).
export function isSpeaking() {
  return !!current || !!pending;
}

function startUtterance(text) {
  const u = new SpeechSynthesisUtterance(text);
  u.rate = 1.0; // a touch slower than before so tips are easy to follow
  u.pitch = 1;
  u.volume = 1;
  u.lang = "en-US";
  const done = () => {
    if (current !== u) return; // already finished, cancelled, or superseded
    clearTimeout(watchdog);
    noteEnded(text);
    current = null;
    if (pending) {
      const next = pending;
      pending = null;
      speakNow(next.text);
    } else if (hooks.afterSpeak) {
      hooks.afterSpeak(); // nothing more to say: let voice.js resume the mic
    }
  };
  u.onstart = () => dlog(`▶ speaking: ${text.slice(0, 40)}`);
  u.onend = () => {
    dlog("■ finished");
    done();
  };
  u.onerror = (e) => {
    dlog(`✗ speech error: ${(e && e.error) || "?"}`);
    done();
  };
  current = u;
  // Some browsers occasionally never fire onend; don't let the queue stall.
  // If this fires early the next prompt still queues behind the current one
  // natively (speak() without cancel), so it still won't cut it off.
  clearTimeout(watchdog);
  watchdog = setTimeout(() => {
    if (current === u) dlog("⏱ no end event — moving on");
    done();
  }, 2000 + text.length * 120);
  const synth = window.speechSynthesis;
  const go = () => {
    if (current !== u) return; // cancelled while waiting
    // iOS Safari can leave speech stuck "paused" (e.g. after the screen
    // locked or the app was backgrounded); nothing plays until resumed.
    if (synth.paused) synth.resume();
    dlog(`→ speak() (speaking=${synth.speaking} pending=${synth.pending} paused=${synth.paused})`);
    synth.speak(u);
  };
  const micPaused = !!(hooks.beforeSpeak && hooks.beforeSpeak());
  if (micPaused || Date.now() - lastCancelAt < AFTER_CANCEL_MS) setTimeout(go, AFTER_CANCEL_MS);
  else go();
}

// Call from a tap handler (app.js). Speaks a silent utterance so iOS Safari
// allows the timer-driven prompts that follow. Done on every training tap
// (not just the first) while nothing is playing, so a later cancel or audio
// interruption can't leave speech locked. Harmless elsewhere.
export function unlockSpeech() {
  if (!speechSupported() || current) return;
  try {
    const synth = window.speechSynthesis;
    if (synth.speaking || synth.pending) return;
    const u = new SpeechSynthesisUtterance(".");
    u.volume = 0;
    u.rate = 2;
    if (synth.paused) synth.resume();
    synth.speak(u);
    if (!unlocked) dlog("unlocked speech from a tap");
    unlocked = true;
  } catch {
    /* try again on the next tap */
  }
}

export function isSpeechUnlocked() {
  return unlocked;
}

// "Test audio" button: must run inside a tap, so it also unlocks speech.
export function testSpeech() {
  unlockSpeech();
  if (!audioEnabled()) return false;
  return speak("Audio prompts are on. You'll hear tips like this during each drill.", {
    priority: PRIORITY.key,
    force: true, // an explicit test always plays
  });
}

// iPhone / iPad (including iPadOS reporting as a Mac), for the silent-mode hint.
export function isAppleMobile() {
  if (typeof navigator === "undefined") return false;
  return (
    /iPhone|iPad|iPod/.test(navigator.userAgent) ||
    (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1)
  );
}

function speakNow(text) {
  try {
    startUtterance(text);
  } catch {
    current = null;
  }
}

// Stop anything currently being spoken and drop anything waiting (used on
// pause, mute, and leaving / finishing the session).
export function cancelSpeech() {
  const wasSpeaking = !!current;
  if (current) noteEnded(current.text);
  pending = null;
  current = null;
  clearTimeout(watchdog);
  if (wasSpeaking && hooks.afterSpeak) hooks.afterSpeak(); // e.g. paused mid-tip
  if (!speechSupported()) return;
  // Only cancel when one of our prompts is playing or queued: iOS Safari can
  // go silent after a needless cancel(), and it would also cancel the silent
  // unlock utterance from the same tap.
  try {
    const synth = window.speechSynthesis;
    // Our own prompts only — never the silent unlock (which shows up as
    // "pending"/"speaking" while it waits to play).
    if (wasSpeaking) {
      lastCancelAt = Date.now();
      dlog("cancel speech");
      synth.cancel();
    }
  } catch {
    /* ignore */
  }
}

// Speak a short prompt without interrupting one already being spoken.
// Returns true if it was spoken or queued, false if audio is off/unavailable.
export function speak(text, { priority = PRIORITY.tip, force = false } = {}) {
  if (!text) return false;
  if (!audioEnabled()) {
    dlog(`skip (audio ${speechSupported() ? "muted" : "unsupported"}): ${String(text).slice(0, 30)}`);
    return false;
  }
  if (suppressed && !force) {
    dlog(`skip (on-screen only while voice is on): ${String(text).slice(0, 30)}`);
    return false;
  }
  text = String(text);
  if (current) {
    if (!pending || priority >= pending.priority) pending = { text, priority };
    dlog(`queued: ${text.slice(0, 30)}`);
    return true;
  }
  speakNow(text);
  return true;
}
