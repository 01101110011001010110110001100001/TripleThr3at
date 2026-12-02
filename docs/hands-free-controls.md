# Hands-free controls & accessible training flow (TRI-18)

Covers two things for the guided session (TRI-12): (1) the **touch** flow is the
always-reliable, glove-friendly baseline, and (2) an **optional voice** layer for
the core transport commands, plus the scope decision for what voice does *not*
try to do.

## Touch is the baseline (always works)

Every session control is a large, glove-friendly target and is always present —
voice is only ever additive, never a replacement:

- Controls use `.large-ctrl` / `.large-start`: **≥64px tall, ≥140px wide**,
  which clears the WCAG 2.5.5 target-size guidance comfortably for gloved taps.
- The transport verbs are always reachable by touch: **Start** (Ready /
  countdown), **Pause / Resume**, **Complete Drill**, **Skip Drill**, **Skip
  Rest**, and **End Workout**.
- **Destructive actions confirm.** "End Workout" opens a confirmation dialog
  before anything is discarded, so neither a fat-fingered tap nor a misheard
  voice command can end a session outright.
- Visible `:focus-visible` rings and the app-wide "icon + text, never colour
  alone" rule apply to every control.

## Voice: the supported subset

Voice is an **opt-in convenience** layer wired to the same session functions as
the touch buttons, so it inherits their phase guards. Exposed commands:

| Say | Does | Notes |
| --- | --- | --- |
| **"Start" / "begin"** | Start the countdown | Ready screen only |
| **"Pause" / "hold"** | Pause the timer | Active / countdown / rest |
| **"Resume" / "continue"** | Resume from pause | Only while paused |
| **"Skip"** | On the rest screen: skip the rest. During a drill (or its Ready / countdown): skip the drill | A "skip" in the first 2 s of a countdown that started from rest is ignored, so a late "skip the rest" can't also skip the next drill |
| **"End" / "stop" / "finish" / "quit"** | Open the End-Workout confirmation | Never ends directly |
| **"Yes"** (or "End" again) | End the workout | Only while that dialog is open, ≥1.5 s after it opened |
| **"Keep going" / "No" / "Resume"** | Close the dialog and carry on | Only while that dialog is open |

Only these are exposed; the UI lists exactly this set so athletes aren't guessing.

### How false triggers are addressed

Always-listening voice mishears things, so the design keeps a mistake cheap:

1. **Opt-in and not persisted.** Nothing listens until the athlete taps the
   toggle (that tap also triggers the microphone-permission prompt). It is *not*
   remembered across reloads, so the mic is never opened by surprise. Within one
   visit, once turned on it stays on for the next workout (restarted by the
   *Choose Training Mode* tap) until the athlete turns it off.
2. **Tiny, exact grammar.** Transcripts are matched on **whole words only**, so
   "restart", "upstart", or "I feel great" never fire a command — anything
   outside the five verbs is ignored.
3. **Destructive command is guarded.** "End" opens the confirmation dialog
   rather than ending, so a mishear can't end a session. The dialog can be
   answered by voice ("Yes" / "Keep going") so hands can stay on the stick,
   but ending always takes two separate utterances at least 1.5 s apart.
   Because "end" is one short syllable, it is also accepted when it's only the
   recogniser's 2nd/3rd guess, at a lower confidence (≥ 0.25), or heard as a
   lone "and" / "in" — safe because all it can do is open the dialog.
4. **Debounced.** A repeated identical command inside 1.2s is dropped.
5. **Phase-guarded.** Commands run through the same functions as touch, so an
   out-of-context command (e.g. "skip" while not resting) is a harmless no-op.
6. **Session-scoped.** Recognition runs only on the guided-session screen and is
   stopped on leaving it or reaching the summary.
7. **Low-confidence rejected.** A positive confidence below 0.5 is treated as a
   mishear (engines that report 0 for continuous results are still accepted).
8. **The coach's own voice is filtered out.** The microphone also hears the
   app's spoken tips. Words the coach said (or is about to say) in the last few
   seconds are removed from the transcript before matching, so a tip can never
   trigger a command, and "eyes up look forward… pause" still runs **pause**.
   Because talking over a tip lowers the engine's confidence score, a low score
   is accepted when what remains after removing the coach's words is a short
   command.
9. **Listening recovers by itself.** Browsers stop recognition on silence and
   some (notably on phones) interrupt it while the page is speaking. Listening
   restarts after a short delay with back-off if the restart fails, and routine
   interruptions (`no-speech`, `aborted`) are not shown as errors.
10. **iPhone / iPad.** iOS can't listen and speak at once: when the page
    speaks it stops the microphone. So with voice on, the mic is **paused while
    the coach speaks and restarted right after** (commands said mid-tip aren't
    heard). If this iPhone refuses that automatic restart, voice stays on,
    shows **Tap to keep listening** once, and from then on (this visit) tips are
    **shown on screen instead of spoken** while voice is on — the panel says
    so. A "mic blocked" message (and voice switching off) only happens if the
    mic never started at all.
    iPhone Safari also rarely marks speech as "final" and keeps one growing
    transcript ("start … pause … skip"), so on iPhone/iPad the app acts on the
    live transcript: it looks only at the newest words (the last three since
    the previous command), so each command fires once and a new command later
    in the same breath is still caught.

## Scope decision — what voice does *not* do

The point of this ticket was to decide what is feasible and ship only that:

- **Unsupported browsers get touch only.** The Web Speech *recognition* API is
  Chromium-family today (Chrome, Edge). Where it's absent (e.g. Firefox), the
  voice panel is **omitted** and replaced with a one-line note that touch always
  works. Nothing half-working is shown.
- **No wake word / always-on assistant.** Out of scope — it would mean
  continuous background listening and a much larger false-trigger surface. Voice
  is a manual, in-session toggle instead.
- **No free-form or drill-specific commands** (e.g. "add a drill", "how many
  reps"). Out of scope; only the five transport verbs are supported.
- **No offline / on-device model.** Recognition uses the browser's built-in
  engine, which may route audio to a cloud service; this is acceptable for a
  convenience toggle but is why it is opt-in and not persisted.

**Conclusion:** voice start/pause/resume/skip/end is feasible as an optional,
capability-gated convenience on Chromium browsers, with touch as the reliable
baseline everywhere. Reviewers should confirm recognition on a **real device
with a microphone** (the in-app Browser pane blocks mic capture), per the
"mobile preview ≠ real device" reviewer note.

## Where it lives

| File | Role |
| --- | --- |
| `frontend/js/voice.js` | Capability check, opt-in recognition lifecycle, the five-command grammar, debounce, and status reporting. |
| `frontend/js/sessionviews.js` | `renderVoice()` / `renderVoiceInner()` — the voice panel shown in every session phase. |
| `frontend/js/app.js` | `handleVoiceCommand()` routes commands to the session controls; disables voice on summary / leaving the session. |
| `frontend/css/styles.css` | `.voice*` panel styles. |

## Diagnosing a phone: the speech debug log

Open the live site with `?debug` before the `#`, e.g.
`…/TripleThr3at/?debug#/home`. A small log appears at the bottom of the screen
showing what happens to every spoken prompt (unlocked, speak() called,
speaking, finished, error, skipped and why) and to the microphone (listening,
paused for the coach, restarted, errors). It stays on across reloads until you
open the site with `?debug=off`. Take a screenshot of it after a drill to see
exactly where speech or listening stops.

## Pause and End: spoken + full-screen takeovers

So an accidental pause is noticed from across the room:

- **Pause** (touch or voice) shows a full-screen orange **PAUSED** takeover
  (huge type, time left, giant Resume button; caution-stripe animation) and the
  coach says *"Workout paused. Say resume, or tap Resume, to keep going."* If
  nothing happens, *"Your workout is still paused…"* is repeated every 30 s, up
  to 4 times. **Resume** says *"Resuming"* and flashes the view green.
- **End workout** shows a full-screen red takeover and asks *"Do you want to end
  your workout? Say yes to end, or keep going to continue."* (reminded every
  30 s, up to 2 times). **Yes** ends it; **Keep going** / **No** returns.
- Focus moves to the takeover's main button (Resume / Keep going) for keyboard
  and screen-reader users. Reduced motion (OS or app setting) stops the
  animations; the colours and text stay.
- Because these prompts contain the command words themselves, a reply of one or
  two words after the coach has stopped talking is always taken as the athlete;
  the coach's own sentence echoing back through the mic is still ignored.
