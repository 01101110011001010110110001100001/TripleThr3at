# StickSmart — User Guide

StickSmart is a web-based hockey training assistant. It gives you guided,
timer-based stickhandling workouts with large, glove-friendly controls, live
heads-up reminders, and saved progress — no account required.

> **Full, current guide:** [project-documentation.md](project-documentation.md)
> (the binder's User Guide, Technical Manual and Project Retrospective). With the
> full app running, camera tracking adds head-up coaching and live **estimated**
> rep counts. On the public site, or with the camera off, StickSmart runs in
> **timer-only mode** and doesn't measure reps or technique.

## 1. Getting started

No account needed. Start the app as the [README](../README.md#run-it-on-your-machine-mac-windows-linux)
says (`docker compose up --build`, for everything including camera tracking), or
serve just the browser app with `python3 scripts/serve_frontend.py`. Then open
<http://localhost:8080>. You start as a **Guest** — browse, build, and
train right away. Everything you save (workouts, preferences, progress) is kept
**in that browser, on that device**.

![StickSmart home screen](images/home.jpg)

**Navigation** is always visible: **Home · Training · Progress · Profile**
(Settings live inside Profile). On a phone these move to a bottom dock, with a
menu button that opens the sidebar as a drawer.

## 2. Key terms

| Term | What it means in StickSmart |
|---|---|
| **Drill** | One exercise (e.g. *Figure Eight Control*), with its own goal, work interval, and technique cue. |
| **Repetition** | What counts as one rep for that drill (shown on the drill's detail page). *Estimated live with camera tracking; not counted in timer-only mode.* |
| **Workout** | An ordered **sequence of drills** you complete in one session. |
| **Rest** | The timed break **between drills** (no rest after the last drill). |
| **Quality / technique feedback** | The **Live coaching** reminders during a drill (heads-up, posture, "ten seconds left"). In timer-only mode these are time-based reminders, not camera measurements. |

## 3. Build a workout

Open **Training**. There are three ways to assemble a session:

- **Manual** — browse the drill library and **+ Add drill** (or use *Add a drill*
  search) to build a custom workout.
- **Preset** — *Quick Hands Builder*, a ready-made 3-drill sequence, kept
  separate from your custom workout.
- **Recommended** — the same sequence surfaced as a clearly-labelled sample.

![Workout builder](images/training-builder.jpg)

Open any drill for **details**: how to perform it, marker placement, equipment,
environment, what counts as one rep, work/rest intervals, and a technique cue
(with an animated movement diagram).

**Review** lists your drills in training order. Reorder by drag or the ↑/↓
controls; remove with one-step **Undo**; **↺ Restore original order** puts the
order back without undoing your settings or removals. Each drill has its own
**Duration** (2–5 min), **Goal** (rep target, for rep-counted drills) and
**Rest after** (30/45/60 s; none after the last drill). Totals (active / rest /
planned) update live. Your custom workout and its settings **persist**, so they
survive navigation and reloads; a preset's settings reset each time you open it.

**Automatically start the next drill after rest** (on by default, also in
Profile → Settings): when rest ends, a three-second countdown starts the next
drill. Turn it off to have each drill wait on its Ready screen.

**Available space** (Setup or Profile → Settings: Small / Medium / Large) flags
drills whose layout needs more room — e.g. Edgework Circuit needs Medium.

## 4. Train a guided session

From **Review**, choose **Choose Training Mode** to start the guided session. Each
drill runs a phase cycle:

**Ready → Countdown (3s) → Active → Rest → … → Summary**

![Guided session — active drill](images/session-active.jpg)

- **Big, glove-friendly controls:** Pause/Resume, Complete Drill, **Skip Drill**
  (moves straight on; the drill shows as *Skipped* in results and Progress and
  never counts as completed — on the last drill it reads *Skip & Finish*), Skip
  Rest (goes straight into the next drill's countdown), and End Workout (which
  confirms first).
- **Pause-aware timers:** paused time and time spent in the end-workout dialog are
  excluded from your elapsed totals.
- **Hard to miss from across the room:** pausing turns the whole screen orange
  with a huge **PAUSED**, the time left, and a giant **Resume** button, and the
  coach says *"Workout paused. Say resume, or tap Resume, to keep going."* — then
  reminds you every 30 seconds (up to 4 times) if nobody responds. **End
  workout** turns the screen red, asks *"Do you want to end your workout? Say yes
  to end, or keep going"*, and accepts **Yes** / **Keep going** by voice or touch.
  Resuming says *"Resuming"* and flashes the screen green. Reduced motion turns
  the animations off.
- **Live coaching:** heads-up / posture reminders and a "ten seconds left"
  prompt. Every cue uses an **icon + words** (never colour alone). **Audio
  prompts** can be muted, and pausing silences them.
  **Test audio** on the Ready screen plays a sample prompt. On iPhone/iPad,
  Safari only allows spoken prompts after a tap, so the app unlocks speech on
  your first tap (e.g. Choose Training Mode); if you hear nothing, turn off
  Silent mode and turn the volume up.
- **Hands-free voice (optional):** say *Start · Pause · Resume · Skip · End*. It's
  off by default, exposes only those commands, and "End" opens a confirmation so
  a mishear can't end your session. Browsers without speech recognition simply
  don't show it — touch always works.
- **Demo speed** (off by default) runs timers ~15× so you can review the flow
  quickly; tick it on the Ready screen. Training is real-time otherwise.

At the end, the **Summary** shows each drill as Completed, Skipped, Partially
completed or Not started, the drills-completed count (with how many were
skipped), elapsed active and rest time, and that it was timer-only.

## 5. See your progress

Open **Progress**. After your first guided session, this is built from **your
real saved metrics** (on this device):

![Progress — saved metrics and recommendations](images/progress.jpg)

- **Latest workout** summary, **this week** and **last 30 days** feedback, and a
  training **streak**.
- **Focus balance** — completed drills per focus.
- **Recommendations** — simple, explainable suggestions that **cite the activity
  they're based on** and link to the drill.
- **Repetitions show "Not measured"** (not `0`) because timer-only mode can't
  count them yet.

Before your first session, Progress shows a helpful empty state with a clearly
labelled example.

## 6. Preferences & accessibility

Open **Profile → Settings**. Every control works and saves instantly on your
device:

![Profile settings](images/profile-settings.jpg)

- **Training environment**, **skill level**, **primary goal** (drives your
  recommendations).
- **Large workout text** and **Reduced motion** (accessibility).
- **Audio prompts** on/off (shared with the session).
- **Optional location** for outdoor weather tips — **off by default**, and
  declining it never blocks indoor training.

The optional **Setup** flow (Home → *Set Up Now*) walks the same choices in a
short, skippable 1-2-3; you can skip it and train immediately.

## 7. Limits to know

- **Timer-only:** no camera, no rep/technique measurement yet.
- **Guest / on-device:** data lives in this browser. Clearing browser data
  removes it. Accounts and cross-device sync are a later update, so there is no
  sign-in button yet.
- **Mobile preview ≠ real device:** test on an actual phone before relying on it.
