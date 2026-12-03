# StickSmart — Frontend (App Shell, Navigation, Builder & Session)

Plain **HTML5 + CSS + vanilla JS** (no framework, no build step). The app shell
and persistent navigation are the TRI-6 deliverable; the drill library, workout
builder, drill details, and workout review are **TRI-11**; the guided
pause-aware workout/rest session runtime is **TRI-12**. When served from
`localhost`/`127.0.0.1` it also talks to Ethan's Python/MySQL API (`js/api.js`,
`js/databaseviews.js`); on any other host (GitHub Pages) the API is never called.
See [Running with the database](../README.md#running-with-the-database-backend--mysql).

> **Naming:** the product UI is branded **StickSmart** (that's the name used in
> the final Figma). **TripleThr3at** is the team / repository name.

## Run it

Any static file server works. From the repo root:

```bash
python3 -m http.server 8080 --directory frontend
```

Then open <http://localhost:8080>. Use port **8080**: the backend API (port 8000)
only accepts requests from an app on 8080.

> ES modules (`<script type="module">`) require `http://`, not opening the
> file directly (`file://`) — use the command above.

## Structure

```
frontend/
  index.html      App shell: skip link, navy sidebar, mobile top bar, <main>, bottom dock
  css/styles.css  Design tokens (CSS custom properties from Figma), layout, responsive, focus styles
  js/app.js       Hash router (+ params), active-nav state, drawer handling, delegated builder actions, drag-reorder
  js/views.js     View render functions (Home, Training/Builder, Drill detail, Review, Progress, Profile, Setup)
  js/workout.js   Workout state: selected drills, add/remove/reorder/undo, preset vs custom, localStorage persistence
  js/session.js   Guided-session state machine: pause-aware timers, phase transitions, finish-early, summary
  js/sessionviews.js  Runtime phase views (ready / countdown / active / rest / summary)
  js/feedback.js  Live technique feedback (TRI-17): cue vocabulary + Web Speech audio layer
  js/voice.js     Hands-free voice control (TRI-18): opt-in, capability-gated speech recognition
  js/drills.js    The 4 drills + workout math (copy/data from Figma + TT3database/drill_catalog.sql)
  js/diagram.js   Inline-SVG rink movement diagrams, one motion path per drill
  js/prefs.js     Guest preferences & profile state (TRI-24): environment, skill/goal, accessibility toggles, optional location opt-in; localStorage-persisted
  js/history.js   Saved workout history & progress metrics (TRI-23): records each finished session, aggregates week/month/streak, builds explainable recommendations
```

## Guided session (TRI-12)

*Choose Training Mode* on the review page begins a **timer-only** guided session
against the chosen order. Each drill runs a phase cycle:

**Ready → Countdown (3s) → Active → Rest → … → Summary**

- **Pause-aware timers.** Active, rest, and countdown timers only advance while
  the session is running; **paused time and time spent in the finish-early
  dialog are excluded** from the elapsed active/rest totals.
- **Controls.** Large, glove-friendly touch targets: Pause/Resume, Complete
  Drill, Skip Rest, and End Workout (with a confirmation dialog).
- **No duplicate completion.** The timer reaching zero and the Complete button
  share one guarded path, so a drill is only completed once.
- **Rest transitions follow the chosen order**; the summary distinguishes a full
  completion from an early finish (with a partially-completed drill marked).
- **Demo speed** (off by default) runs timers ~15× when you tick it on the Ready
  screen, so the whole flow can be reviewed in a minute; timers are real-time otherwise.

Camera / simulated-tracking mode and the AI advisor are a later ticket (TRI-15);
the session is labeled timer-only throughout.

## Live technique feedback (TRI-17)

During the active phase a **Live coaching** panel shows heads-up / posture
reminders and a **ten-seconds-left** prompt, with optional spoken audio. It is
honest that this is **timer-only mode** — the cues are time-based reminders, not
camera measurements — and it exposes an `ingestTrackingEvent()` seam so that
when tracking (TRI-15) lands, real positive / corrective cues render in the same
panel with no view changes. Prompts are **rate-limited**, every cue uses an
**icon + worded label (never colour alone)**, **audio can be muted** (persists in
`localStorage`), and **pausing silences prompts**. Full notes:
[`docs/live-feedback.md`](../docs/live-feedback.md).

## Hands-free controls (TRI-18)

**Touch is the always-on baseline** — every control is a large (≥64px),
glove-friendly target, and destructive actions (End Workout) confirm first. On
top of that, an **optional voice** layer handles the core transport commands
(*start · pause · resume · skip · end*) via the browser's speech-recognition
API. It is **opt-in** (off by default, not persisted), exposes only the
supported commands, and is built to survive mishears: a tiny whole-word grammar,
"End" routed to the confirmation dialog, debouncing, and phase guards. Browsers
without recognition support (e.g. Firefox) simply don't show it — touch still
works. Scope decision and false-trigger handling:
[`docs/hands-free-controls.md`](../docs/hands-free-controls.md).

## Workout builder (TRI-11)

Three ways to assemble a session, all reachable from **Training**:

- **Manual** — browse the drill library and `+ Add drill` (or the *Add a drill*
  search) to build a custom workout; each drill is added once.
- **Preset** — *Quick Hands Builder*, a ready-made 3-drill sequence kept
  **separate** from the custom workout.
- **Recommended** — the same sequence surfaced as a clearly labeled sample.

Open any drill for **details**: how to perform it (numbered steps), marker
placement, equipment, environment, measurement, work/rest intervals, what counts
as one rep, and a technique cue (plus an animated movement diagram).

**Review** lists the chosen drills in training order. Reorder by drag, or with
the ↑/↓ controls; remove with one-step **Undo**; **Restore original order**
resets order only. Each drill has its own Duration, Goal (rep drills) and Rest
after (not shown for the last drill); totals (active / rest / planned) update
live. The plan — order plus per-drill settings — is what *Choose Training Mode*
hands to the guided session, so Ready, Active, Rest and the Summary all use the
chosen values. The custom workout and its settings **persist** to
`localStorage` (`sticksmart.workout.v1`) so guest state survives reloads.

Preferences also include **Automatically start next drill** (rest → countdown,
default on; skipping rest always counts down) and **Available space**
(Small/Medium/Large; each drill declares the space it needs in `js/drills.js`).

## Navigation (matches the final Figma)

Persistent destinations: **Home · Training · Progress · Profile**. **Settings
live inside Profile** (per the final Figma / TRI-5 PDF §5).

- **Desktop (≥768px):** a navy **left sidebar** with the StickSmart brand and
  the four destinations. The active item gets a navy fill and an orange left
  accent bar.
- **Phones (<768px):** a fixed **bottom dock** with the four destinations, plus
  a hamburger (top bar) that slides the sidebar in as a **drawer**. The drawer
  closes after a destination is selected, on Esc, and on backdrop tap.

Routes are hash-based: `#/home`, `#/training`, `#/drill/<slug>`, `#/review`,
`#/session`, `#/progress`, `#/profile`, `#/setup` (and `#/profile#settings` to
jump to the Settings section).

## Accessibility & status

- Skip link to main content; `aria-current="page"` on the active destination.
- Visible keyboard focus on every control (`:focus-visible`), focus moves to
  the main region on route change, and the drawer traps focus / closes on Esc /
  restores focus to its trigger.
- Status is conveyed with **icon + text, never colour alone** (Guest pill,
  active-nav orange bar/underline, sample-data pill).
- Honours `prefers-reduced-motion`.

## Results, progress & recommendations (TRI-23)

Progress is built from **real saved metrics**, never fabricated data. Every
guided session that reaches its summary (complete *or* ended early) is recorded
by `js/history.js` to `localStorage` (guest, on-device).

- **Latest workout** — a post-workout summary of your most recent session.
- **This week / Last 30 days** — session counts, active time, drills completed,
  with an honest week-over-week trend that **distinguishes "no prior data" from
  "zero"**.
- **Focus balance** — completed drills per focus, as labelled bars (icon + text
  + count, never colour alone).
- **Recommendations** — simple, **explainable rule-based** suggestions that each
  **cite the activity they're based on** (e.g. "you completed Puck control 4× but
  Awareness 0× in the last 2 weeks"), linking to the drill. With **no history
  there are no recommendations** — nothing is simulated.

**Honesty:** timer-only mode can't measure repetitions, so reps are shown as
**"Not measured"**, never as `0`. Rep/technique measurements arrive with camera
tracking (TRI-15). Full notes:
[`docs/progress-and-recommendations.md`](../docs/progress-and-recommendations.md).

## Settings, profile & optional setup (TRI-24)

**Settings live inside Profile** (per the final Figma). Every control is
**functional** — nothing is a decorative placeholder:

- **Training environment** (Indoor / Outdoor), **skill level**, and **primary
  goal** — persisted preferences; primary goal drives the Progress
  recommendations in a later ticket.
- **Accessibility:** *Large workout text* scales the rem base app-wide (session
  timers included); *Reduced motion* turns off diagram/interface animation. Both
  apply instantly as classes on `<html>` and persist.
- **Workout cues:** the *Audio prompts* toggle shares one source of truth with
  the guided session (`js/feedback.js`), so it never diverges. Training mode is
  shown honestly as **Timer-only** — camera tracking is labeled as a later
  update, not a flip-on fake.
- **Optional location** for outdoor weather tips is **off by default** and
  nothing gates training on it, so **declining never blocks indoor training**.

The **optional setup flow** (`#/setup`) writes the same preferences in a short,
skippable 1-2-3 (Environment → Profile → Mode); the outdoor location opt-in only
appears when Outdoor is chosen. Every state and preference is conveyed with
**icon + text**, never colour alone.

Full scope decisions: [`docs/settings-and-profile.md`](../docs/settings-and-profile.md).

## Guest state

The app runs as a **Guest** (no account needed to browse or train). Guest data —
the custom workout (`js/workout.js`), preferences (`js/prefs.js`), and audio
choice (`js/feedback.js`) — persists to `localStorage` on the device. Profile
states this limit plainly: there is **no sign-in button** because account
sign-in / cross-device sync is a later ticket, so nothing pretends to be an
account yet.

## Theme

Design tokens in `:root` (`css/styles.css`) are taken from the final Figma
prototype: light paper background `#f5f7f8`, white cards, navy ink `#13233a`,
primary blue `#1676b9`, orange accent `#ff9e1b`, 16px radius, **Work Sans** body,
**Roboto Slab** headings and **DM Mono** eyebrows/tags/labels
(loaded from Google Fonts). Adjust the whole theme from that one `:root` block.

## Scope

Shell, navigation, drill library, workout builder, drill details, review/reorder,
and the **timer-only guided session** (active/rest timers, pause/resume,
finish-early, completion summary). **Camera / simulated-tracking mode** and the
AI advisor (TRI-15), the full setup wizard, and real auth/persistence are
placeholders here and ship in later tickets.

## Note for reviewers

**Mobile preview ≠ real device.** Test on an actual phone before the handoff
(TRI-5 PDF §5), not just the browser's responsive mode.
