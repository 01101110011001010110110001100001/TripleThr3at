// Hands-free voice control — supported-subset, opt-in, false-trigger-safe (TRI-18).
// -------------------------------------------------------------------------
// Touch is always the reliable baseline (big glove-friendly controls); voice is
// an **optional** convenience layer for the core transport commands. It is only
// exposed when the browser actually supports the Web Speech *recognition* API
// (Chromium-family today), so unsupported browsers simply never see it.
//
// False triggers are the main risk with always-listening voice, so:
//   • It is **opt-in** (off by default) and **not persisted** — nothing listens
//     until the athlete taps the toggle (that tap is also the gesture that
//     requests microphone permission), and a reload starts fresh (no surprise
//     mic access).
//   • Only an **exact, tiny grammar** maps to commands; anything else is ignored.
//   • The destructive command ("end") never ends directly — the caller routes it
//     to the existing confirmation dialog, so a misheard word cannot end a
//     session.
//   • Repeated identical commands are **debounced**.
//   • Recognition is scoped to the guided session and stopped on leaving it.
//
//   • The coach's own spoken tips are filtered out of what the mic hears, so
//     the coach can't trigger a command and talking over a tip still works.
//   • If the browser interrupts the mic (e.g. while the page is speaking),
//     listening restarts automatically with a short back-off.
//
// See docs/hands-free-controls.md for the full scope decision.

import { recentCoachSpeech } from "./feedback.js";

const DEBOUNCE_MS = 1200;
const RESTART_MIN_MS = 250; // first restart delay after recognition ends
const RESTART_MAX_MS = 4000; // back-off ceiling when restarts keep failing
// Errors that are a normal part of continuous listening, not worth showing.
const QUIET_ERRORS = ["no-speech", "aborted", "audio-capture", "network"];

// The exposed, supported command set. `words` are matched as whole words/phrases
// (longer phrases listed first so "end workout" wins over "end").
const VOCAB = [
  { cmd: "start", label: "“Start”", words: ["start", "begin"] },
  { cmd: "pause", label: "“Pause”", words: ["pause", "hold"] },
  { cmd: "resume", label: "“Resume”", words: ["resume", "continue"] },
  { cmd: "skip", label: "“Skip”", words: ["skip"] },
  { cmd: "end", label: "“End”", words: ["end workout", "stop workout", "end", "stop"] },
];

let rec = null;
let enabled = false;
let listening = false;
let lastHeard = "";
let lastCommand = "";
let error = "";
let onCommand = null;
let onStatus = null;
let lastCmdName = "";
let lastCmdAt = 0;
let restartTimer = null;
let restartDelay = RESTART_MIN_MS;

export function voiceSupported() {
  return (
    typeof window !== "undefined" &&
    ("SpeechRecognition" in window || "webkitSpeechRecognition" in window)
  );
}

// Register the command + status callbacks (wired once in app.js).
export function initVoice({ onCommand: oc, onStatus: os } = {}) {
  onCommand = oc || null;
  onStatus = os || null;
}

export function getVoiceStatus() {
  return {
    supported: voiceSupported(),
    enabled,
    listening,
    lastHeard,
    lastCommand,
    error,
    commands: VOCAB.map(({ cmd, label }) => ({ cmd, label })),
  };
}

function emitStatus() {
  if (onStatus) onStatus(getVoiceStatus());
}

function words(text) {
  return String(text || "")
    .toLowerCase()
    .replace(/[^a-z\s]/g, " ")
    .split(/\s+/)
    .filter(Boolean);
}

// Remove the coach's own recent words from a transcript. The mic picks up the
// page's spoken tips too, so "eyes up look forward pause" becomes "pause", and
// a tip that happened to contain a command word can never trigger it.
// Returns { text, overlap } — overlap is true if any coach words were removed.
export function stripCoachSpeech(transcript, coachText = recentCoachSpeech()) {
  const heard = words(transcript);
  const coach = new Set(words(coachText));
  if (!coach.size) return { text: heard.join(" "), overlap: false };
  const kept = heard.filter((w) => !coach.has(w));
  return { text: kept.join(" "), overlap: kept.length < heard.length };
}

// Map a raw transcript to a supported command, or null. Whole-word match only.
export function parse(transcript) {
  const t = ` ${transcript.toLowerCase().replace(/[^a-z\s]/g, " ")} `.replace(/\s+/g, " ");
  for (const { cmd, words } of VOCAB) {
    for (const w of words) {
      if (t.includes(` ${w} `)) return cmd;
    }
  }
  return null;
}

function buildRecognition() {
  const Ctor = window.SpeechRecognition || window.webkitSpeechRecognition;
  const r = new Ctor();
  r.lang = "en-US";
  r.continuous = true;
  r.interimResults = false;
  r.maxAlternatives = 1;

  r.onstart = () => {
    listening = true;
    error = "";
    restartDelay = RESTART_MIN_MS; // a successful start resets the back-off
    emitStatus();
  };

  r.onresult = (e) => {
    const res = e.results[e.results.length - 1];
    if (!res || !res.isFinal) return;
    const alt = res[0];
    lastHeard = (alt.transcript || "").trim();
    const { text, overlap } = stripCoachSpeech(lastHeard);
    const cmd = parse(text);
    // Some engines report confidence 0 for continuous results; accept those,
    // but reject a low positive confidence as a likely mishear. When the coach
    // was talking at the same time the score reflects the mixed audio, not the
    // athlete — so accept it if what's left after removing the coach's words
    // is just a short command.
    const confOk =
      !alt.confidence ||
      alt.confidence >= 0.5 ||
      (overlap && words(text).length <= 3);
    if (cmd && confOk) {
      const now = Date.now();
      if (cmd === lastCmdName && now - lastCmdAt < DEBOUNCE_MS) {
        emitStatus();
        return; // debounce repeats
      }
      lastCmdName = cmd;
      lastCmdAt = now;
      lastCommand = cmd;
      emitStatus();
      if (onCommand) onCommand(cmd);
    } else {
      emitStatus(); // heard something, but not a command
    }
  };

  r.onerror = (e) => {
    const code = e.error || "error";
    if (code === "not-allowed" || code === "service-not-allowed") {
      error = code;
      enabled = false;
      listening = false;
      clearTimeout(restartTimer);
    } else if (!QUIET_ERRORS.includes(code)) {
      error = code;
    }
    emitStatus();
  };

  r.onend = () => {
    listening = false;
    // Continuous recognition stops itself on silence, and some browsers stop it
    // while the page is speaking. Restart while enabled — after a short delay,
    // since restarting instantly can throw and leave voice "on" but deaf.
    if (enabled) scheduleRestart();
    emitStatus();
  };

  return r;
}

function scheduleRestart() {
  clearTimeout(restartTimer);
  restartTimer = setTimeout(() => {
    if (!enabled || !rec) return;
    try {
      rec.start();
    } catch {
      // Not ready yet (still stopping) — try again, backing off.
      restartDelay = Math.min(restartDelay * 2, RESTART_MAX_MS);
      scheduleRestart();
    }
  }, restartDelay);
}

export function enableVoice() {
  if (!voiceSupported()) return false;
  if (!rec) rec = buildRecognition();
  enabled = true;
  error = "";
  lastHeard = "";
  lastCommand = "";
  try {
    rec.start();
  } catch {
    /* start() throws if already running — fine */
  }
  emitStatus();
  return true;
}

export function disableVoice() {
  enabled = false;
  listening = false;
  clearTimeout(restartTimer);
  restartDelay = RESTART_MIN_MS;
  if (rec) {
    try {
      rec.stop();
    } catch {
      /* ignore */
    }
  }
  emitStatus();
}

export function toggleVoice() {
  if (enabled) {
    disableVoice();
    return false;
  }
  return enableVoice();
}

export function isVoiceEnabled() {
  return enabled;
}
