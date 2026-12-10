# StickSmart — Demo Script (TRI-30)

**Owner:** Nela · **Final presentation** · Target length: ~6 minutes.

A full, end-to-end walkthrough of the working release, with **live camera
tracking** at its centre. Each step lists what to **do**, what to **say**, and the
screen it lands on. Screenshots here are from the current build; recapture them if
the UI changes before the demo.

## Before the presentation

**Run it on the laptop where the vision engine is built** (see
[backend/README.md → Camera Tracking](../backend/README.md)). Anywhere else, the app
still works, but only in timer-only mode.

1. Start MySQL, then run `./scripts/start-local.sh`. Wait for both lines:
   **✓ API and database OK.** and **✓ Camera tracking ready.**
2. Open <http://localhost:8080> and allow the camera when the browser asks (do it
   once beforehand so the permission prompt doesn't interrupt the demo).
3. **Place the camera:**
   - Put it about 2–3 m away, at waist height, so your whole body *and* some floor
     in front of your feet are in frame.
   - Have the light in front of you, not behind you (a window behind you makes the
     room "too bright").
   - Do one practice run in the presentation room itself.
4. **Fill Progress:** complete one or two guided sessions first, with **Demo
   speed** ticked on the Ready screen (~15×, so this is quick).
5. **Prepare the live workout:**
   - Build a two-drill workout and set both drills to **2:00** in **Review
     Workout**. Timers are real-time.
   - For the session itself, leave Demo speed **off**, so the head-down part has
     time to happen.
6. Have a stick and puck (or ball) ready to stickhandle in front of the camera.

---

## 0. Framing (15s)

> "StickSmart is a web-based hockey training assistant. It guides and times your
> stickhandling workout, saves your progress, and — with your camera on — watches
> your form live. The first thing it coaches is the habit every coach yells about:
> **keep your head up**."

## 1. Home (20s)

- **Do:** Start on **Home**.
- **Say:** "No account needed — you start as a guest. The note here says exactly
  what's measured: the camera warns you when your head drops and estimates your
  reps live. Rep estimates aren't saved to Progress yet, and the app says so."

![Home](images/home.jpg)

## 2. Build a workout (40s)

- **Do:** Click **Explore Training**. Show the three paths: **Manual**, **Preset
  (Quick Hands Builder)**, **Recommended**. Open one drill's **details**
  (instructions, marker placement, what counts as a rep, technique cue, animated
  diagram). Add a drill with **+ Add drill**.
- **Say:** "A *drill* is one exercise; a *workout* is the ordered sequence. Each
  drill explains exactly how to do it."

![Workout builder](images/training-builder.jpg)

## 3. Review (20s)

- **Do:** Click **Review Workout**. Reorder one row, then show the two drills at
  **2:00** and the live active/rest/planned totals.
- **Say:** "This is the exact order the session runs. Durations, goals and rest
  are all adjustable — I've kept them short for today."

## 4. Camera setup (45s) — the new part

- **Do:**
  1. Click **Choose Training Mode**.
  2. On **Ready**, flip **Camera tracking** on. The preview opens with the
     skeleton drawn over you.
  3. Step back into position.
  4. Point out the checklist under the preview: **✓ Whole body · ✓ Floor space ·
     ✓ Light · ✓ Head reference**. If something is wrong, the coach says it out
     loud in one sentence (for example "Your whole body isn't in the frame.").
  5. When it says *"Look straight at the camera and hold still for a moment"*,
     do that. It answers *"You're all set — camera tracking is on."*
- **Say:** "The camera runs Kem's computer-vision engine — a pose model and a puck
  model — on this laptop, about ten times a second. Before it coaches, it checks
  that it can actually see me, and then learns what *my* head-up looks like, so
  it's judging me against myself, not an average person."

## 5. Guided session with live coaching (90s) — the core

- **Do:**
  1. Start the **3-second countdown**.
  2. On **Active**, point out the large timer, **Complete Drill** / **Pause**, the
     **CAMERA TRACKING** tag and the status line (`Tracking · puck tracked · head
     up`).
  3. Stickhandle with your eyes up for a few seconds.
  4. Then **look down at the puck and keep it down for a second or two**: the
     face on the skeleton turns red, and the coach says *"Head up — eyes forward,
     not down at the puck."*
  5. Lift your head: *"Good — eyes up."*
  6. Point out the **rep counter** under the timer (*"12 / 80 loops · estimated"*).
     Keep doing loops: every 10 the coach says *"10 loops down, 70 to go"*, and
     *"Goal reached"* at the target. (Quick Hands calls out every 20 touches.)
  7. Pause once to show timers freeze, resume, then **Complete Drill** into
     **Rest** and on into the second drill. The camera carries on, and the rep
     counter starts again at 0.
  8. Finish the workout.
- **Say:** "A quick glance down doesn't trigger it — only a head that stays down.
  And it won't nag: one warning per head-down, and at most one every eight seconds.
  The rep count is Kem's estimate from the puck's path (loops), the player's
  side-to-side movement (edgework) and puck direction changes (touches): it's an
  estimate, so we label it one. The written tip on screen is guidance; what it
  *speaks* is what the camera measured."

![Guided session — active drill](images/session-active.jpg)

## 6. Summary (20s)

- **Do:** On the **Summary**, show:
  - the drills completed,
  - elapsed active and rest time,
  - the **Camera tracking** line, with its head-down warnings and seconds head
    down.
- **Say:** "This is what the camera measured during the session — the warnings I
  just heard, and how long my head was down in total. For now it lives on this
  summary; keeping it in Progress is next."

## 7. Progress & recommendations (40s)

- **Do:** Open **Progress**. Show the latest-workout summary, this week / last 30
  days, the streak, the focus-balance bars and a recommendation.
- **Say:** "Built from **real saved sessions**, not demo data. Reps still show
  **'Not measured'** here — the live estimates aren't saved yet, and 'not
  measured' is different from zero. Saving them is next. Recommendations are simple rules that **cite the activity they're
  based on**."

![Progress](images/progress.jpg)

## 8. Settings & privacy (25s)

- **Do:** Open **Profile → Settings**:
  1. Show the **Camera tracking** switch: it's the default mode for every workout.
  2. Toggle **Large workout text** and **Reduced motion**.
  3. Point out that location opt-in is off by default.
- **Say:** "Camera frames go to the StickSmart server on this computer, are analysed
  and thrown away — no video is stored. Accessibility settings apply app-wide."

![Profile settings](images/profile-settings.jpg)

## 9. Close (15s)

> "So: a guided, honest, accessible hockey trainer that already watches your head
> position live, and is built to grow — the same engine tracks the puck and your
> training zone, which is the next thing we'll coach on."

---

## If something goes wrong

- **The camera won't start, or the coach keeps naming a setup problem:**
  1. Fix what it says: step back, turn on a light, or move the camera.
  2. If you're short on time, flip **Camera tracking** off. The workout carries on
     in timer-only mode.
  3. Say: "That's the timer-only fallback; nothing is lost."
- **It doesn't warn on head-down:**
  1. Check that **✓ Head reference** is ticked. If not, look at the camera and
     hold still.
  2. Keep your head down a little longer (about a second).
  3. Make sure your face is in view: the status line reads "face not in view" when
     it isn't.
- **"Camera tracking off" when the stack starts:** the vision engine isn't built
  on this machine. Present from the laptop where it is.
- **Last resort:** play the fallback recording below.

## Demo logistics

- **Primary:** live on the laptop with the vision engine, at 1280×800 or larger,
  camera set up as described above.
- **Fallback recording:** record a screen capture of this exact script, with the
  camera part, as a backup. _(Owner to attach the recording link here before the
  presentation.)_
- **Reset between runs:** to show the empty Progress state, clear the browser's
  site data (or use a private window).

## Handoff checklist

- [x] Demo follows the working release end to end.
- [ ] `session-active.jpg` recaptured with camera tracking on (skeleton visible).
  _(human step: needs a real camera)_
- [ ] Head-down warning rehearsed with a real camera in the presentation room.
  _(human step)_
- [ ] Fallback screen recording captured and linked above. _(human step)_
- [ ] User guide + demo script reviewed by a teammate. _(human step)_
