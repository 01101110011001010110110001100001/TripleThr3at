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

import {
  recentCoachSpeech,
  coachSpeakingNow,
  isAppleMobile,
  setSpeechSuppressed,
  setSpeechHooks,
  dlog,
} from "./feedback.js";

const DEBOUNCE_MS = 1200;
const RESTART_MIN_MS = 250; // first restart delay after recognition ends
const RESTART_MAX_MS = 4000; // back-off ceiling when restarts keep failing
// Errors that are a normal part of continuous listening, not worth showing.
const QUIET_ERRORS = ["no-speech", "aborted", "audio-capture", "network"];

// The exposed, supported command set. `words` are matched as whole words/phrases
// (longer phrases listed first so "end workout" wins over "end").
// "confirm" / "keep" only do anything while the End-workout dialog is open
// (app.js), so their everyday words ("yes", "no") can't act at other times.
// They're listed last so a transport command in the same phrase wins.
const VOCAB = [
  { cmd: "start", label: "“Start”", words: ["start", "begin"] },
  { cmd: "pause", label: "“Pause”", words: ["pause", "hold"] },
  { cmd: "resume", label: "“Resume”", words: ["resume", "continue"] },
  { cmd: "skip", label: "“Skip”", words: ["skip"] },
  {
    cmd: "end",
    label: "“End”",
    words: ["end workout", "stop workout", "finish workout", "end", "stop", "finish", "quit"],
  },
  { cmd: "keep", label: "“Keep going”", words: ["keep going", "keep training", "never mind", "cancel", "no"], dialogOnly: true },
  { cmd: "confirm", label: "“Yes”", words: ["yes end", "yes", "confirm"], dialogOnly: true },
];

// "End" is one short syllable and recognisers often return it as one of these.
// They only count when they are the ENTIRE utterance, and "end" only ever
// opens the confirmation dialog — so a stray "and" can't end anything.
const END_SOUNDALIKES = ["and", "in", "an", "ant", "ends", "ended", "hand"];

// Commands whose effect is guarded (a dialog opens, or the dialog must already
// be open) accept a lower confidence score, because short words like "end"
// and "yes" routinely score low even when said clearly.
const LOW_CONFIDENCE_OK = { end: 0.25, confirm: 0.25, keep: 0.25 };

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
// Did the mic start at least once since voice was turned on? If so, a later
// "not-allowed" is iPhone refusing a restart that wasn't from a tap — not the
// athlete blocking the mic — so voice stays on and asks for one tap instead.
let everStarted = false;
let needsTap = false;
let failedRestarts = 0;
const MAX_FAILED_RESTARTS = 3;

// Voice stays on across workouts for the rest of this visit once the athlete
// turns it on (never persisted, so a reload starts with voice off).
let wanted = false;

// iPhone/iPad half-duplex: the mic is paused while the coach speaks and
// restarted afterwards. If iOS refuses that restart, we fall back (for the
// rest of the visit) to showing tips without speaking them.
let pausedForSpeech = false;
let resumingAfterSpeech = false;
let duplexFailed = false;

function halfDuplex() {
  return enabled && isAppleMobile() && !duplexFailed;
}

function duplexFallback() {
  dlog("mic: iPhone refused restart → tips on screen only");
  duplexFailed = true;
  resumingAfterSpeech = false;
  pausedForSpeech = false;
  setSpeechSuppressed(true);
  needsTap = true; // one tap restarts the mic; tips stay on screen after that
  listening = false;
  emitStatus();
}

setSpeechHooks({
  beforeSpeak() {
    if (!halfDuplex() || !rec || needsTap || pausedForSpeech) return pausedForSpeech;
    pausedForSpeech = true;
    dlog("mic: pause for coach");
    clearTimeout(restartTimer);
    listening = false;
    try {
      rec.stop();
    } catch {
      /* not running */
    }
    emitStatus();
    return true;
  },
  afterSpeak() {
    if (!pausedForSpeech) return;
    pausedForSpeech = false;
    if (!enabled || !rec) return;
    resumingAfterSpeech = true;
    dlog("mic: restart after coach");
    try {
      rec.start();
    } catch {
      dlog("mic: restart threw → fallback");
      duplexFallback();
    }
  },
});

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
    needsTap,
    appleMobile: isAppleMobile(),
    tipsOnScreenOnly: duplexFailed,
    lastHeard,
    lastCommand,
    error,
    commands: VOCAB.filter((v) => !v.dialogOnly).map(({ cmd, label }) => ({ cmd, label })),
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
  const only = words(transcript);
  if (only.length === 1 && END_SOUNDALIKES.includes(only[0])) return "end";
  const t = ` ${transcript.toLowerCase().replace(/[^a-z\s]/g, " ")} `.replace(/\s+/g, " ");
  for (const { cmd, words } of VOCAB) {
    for (const w of words) {
      if (t.includes(` ${w} `)) return cmd;
    }
  }
  return null;
}

// Words of each result (by index, per recognition run) already acted on:
// { count, prefix } — prefix lets us tell a growing transcript from a brand
// new phrase that an engine put in the same slot.
let consumed = new Map();

function tryCommand(alts, { live }) {
  // Check each alternative the engine offers and take the first that is a
  // command with an acceptable confidence.
  for (const { text: raw, confidence } of alts) {
    let { text, overlap } = stripCoachSpeech(raw);
    // Prompts like "Workout paused. Say resume…" contain the very word the
    // athlete is asked to say. A reply of one or two words once the coach has
    // stopped talking is the athlete, not an echo (an echo of the coach comes
    // through as a longer run of her words), so check the raw reply too.
    if (!parse(text) && !coachSpeakingNow() && words(raw).length <= 2 && parse(raw)) {
      text = words(raw).join(" ");
      overlap = false;
    }
    const c = parse(text);
    if (!c) continue;
    const short = words(text).length <= 3;
    // Live (not-yet-final) text only counts when it's just a short command.
    if (live && !short) continue;
    // Some engines report confidence 0 for continuous/live results; accept
    // those, but reject a low positive confidence as a likely mishear. When
    // the coach was talking the score reflects the mixed audio, so accept it
    // if what's left after removing the coach's words is short.
    const ok =
      !confidence ||
      confidence >= 0.5 ||
      confidence >= (LOW_CONFIDENCE_OK[c] || 1) ||
      (overlap && short);
    if (ok) return c;
  }
  return null;
}

function handleResult(res, index) {
  if (!res || !res[0]) return;
  const live = !res.isFinal;
  if (live && !interimMode) return;
  const full = words(res[0].transcript);
  const prev = consumed.get(index);
  const continues =
    prev && full.length >= prev.count && full.slice(0, prev.count).join(" ") === prev.prefix;
  const done = continues ? prev.count : 0;
  // Only the words added since the last command from this result. For live
  // text, just the last few of them — a command is said on its own, and
  // earlier chatter in the same breath shouldn't hide it.
  const tailOf = (t) => {
    const tail = words(t).slice(done);
    return (live ? tail.slice(-3) : tail).join(" ");
  };
  const alts = [];
  for (let a = 0; a < res.length; a++) {
    if (res[a]) alts.push({ text: tailOf(res[a].transcript), confidence: res[a].confidence });
  }
  lastHeard = (res[0].transcript || "").trim();
  const cmd = alts.length && alts[0].text ? tryCommand(alts, { live }) : null;
  if (!cmd) {
    emitStatus(); // heard something, but not (yet) a command
    return;
  }
  consumed.set(index, { count: full.length, prefix: full.join(" ") });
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
}

// iPhone/iPad: act on live results (see onresult below). Set when the
// recogniser is built.
let interimMode = false;

function buildRecognition() {
  const Ctor = window.SpeechRecognition || window.webkitSpeechRecognition;
  const r = new Ctor();
  r.lang = "en-US";
  r.continuous = true;
  interimMode = isAppleMobile();
  r.interimResults = interimMode;
  r.maxAlternatives = 3; // a short word like "end" is often only the 2nd/3rd guess

  r.onstart = () => {
    dlog("mic: listening");
    listening = true;
    error = "";
    restartDelay = RESTART_MIN_MS; // a successful start resets the back-off
    consumed = new Map(); // result indexes restart with each recognition run
    everStarted = true;
    needsTap = false;
    failedRestarts = 0;
    resumingAfterSpeech = false;
    emitStatus();
  };

  // iPhone Safari rarely marks a result final in continuous mode and keeps
  // one growing transcript ("start … pause … skip"). So on iPhone/iPad we also
  // read live (interim) results, and for every result we only look at the
  // words added since we last acted on it — nothing fires twice, and a new
  // command later in the same breath is still caught. Other browsers deliver
  // one final result per phrase, which takes the same path.
  r.onresult = (e) => {
    for (let i = e.resultIndex || 0; i < e.results.length; i++) {
      handleResult(e.results[i], i);
    }
  };

  r.onerror = (e) => {
    const code = e.error || "error";
    dlog(`mic error: ${code}`);
    if ((code === "not-allowed" || code === "service-not-allowed") && resumingAfterSpeech) {
      // iOS won't restart the mic after the coach spoke: show tips instead.
      duplexFallback();
    } else if ((code === "not-allowed" || code === "service-not-allowed") && everStarted) {
      // Worked before, refused now: iPhone won't restart the mic without a tap.
      needsTap = true;
      listening = false;
      clearTimeout(restartTimer);
    } else if (code === "not-allowed" || code === "service-not-allowed") {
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
    dlog("mic: stopped");
    listening = false;
    // Continuous recognition stops itself on silence, and some browsers stop it
    // while the page is speaking. Restart while enabled — after a short delay,
    // since restarting instantly can throw and leave voice "on" but deaf.
    // While paused for the coach to speak, afterSpeak() restarts the mic.
    if (enabled && !needsTap && !pausedForSpeech) scheduleRestart();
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
      // Not ready yet (still stopping) — try again, backing off. After a few
      // failures stop retrying and ask for a tap (iPhone needs one).
      failedRestarts += 1;
      if (failedRestarts >= MAX_FAILED_RESTARTS) {
        needsTap = true;
        emitStatus();
        return;
      }
      restartDelay = Math.min(restartDelay * 2, RESTART_MAX_MS);
      scheduleRestart();
    }
  }, restartDelay);
}

export function enableVoice() {
  if (!voiceSupported()) return false;
  if (!rec) rec = buildRecognition();
  enabled = true;
  wanted = true;
  error = "";
  lastHeard = "";
  lastCommand = "";
  everStarted = false;
  needsTap = false;
  failedRestarts = 0;
  pausedForSpeech = false;
  // Only if this iPhone already refused to restart the mic after speech.
  if (isAppleMobile() && duplexFailed) setSpeechSuppressed(true);
  try {
    rec.start();
  } catch {
    /* start() throws if already running — fine */
  }
  emitStatus();
  return true;
}

// "Tap to keep listening" — must be called from a tap (iPhone requirement).
export function resumeListening() {
  if (!enabled || !rec) return;
  needsTap = false;
  failedRestarts = 0;
  restartDelay = RESTART_MIN_MS;
  try {
    rec.start();
  } catch {
    /* already running */
  }
  emitStatus();
}

export function disableVoice() {
  enabled = false;
  listening = false;
  needsTap = false;
  pausedForSpeech = false;
  resumingAfterSpeech = false;
  setSpeechSuppressed(false);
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
    wanted = false; // the athlete turned it off — don't bring it back
    disableVoice();
    return false;
  }
  return enableVoice();
}

// Leaving a workout (summary / another page) stops the mic but remembers that
// the athlete wants voice, so the next workout starts with it on.
export function suspendVoice() {
  if (enabled) disableVoice();
}

// Call from the "Choose Training Mode" tap (iPhone needs a tap to start the mic).
export function resumeVoiceIfWanted() {
  if (wanted && !enabled) enableVoice();
}

export function isVoiceEnabled() {
  return enabled;
}
