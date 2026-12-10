# StickSmart: Project Documentation

**Triple Thr3at** · Hockey Training Assistant

CSC 43000 · Fall 2026

Team: Nela Suljic · Kemuel Atayi · Ethan Fountain

Client: Professor Huang

Source code: <https://github.com/01101110011001010110110001100001/TripleThr3at>

Release documented here: **v1.3.1** (December 9, 2026)

---

## Binder contents

**Spine label:** TRIPLE THR3AT · StickSmart · CSC 43000 · Fall 2026

How to read this binder: it has three parts. Each part starts with a title
page that says what the part is for and who should read it. Each of the eight
tabs then starts on a new page.

| Tab | Section | Page heading |
|---|---|---|
| (front) | | Cover page, these contents |
| 1 | User Guide | Part 1 title page, then Getting started and installing |
| 2 | User Guide | Using the app |
| 3 | Technical Manual | Part 2 title page, then Architecture |
| 4 | Technical Manual | App flow (UML) |
| 5 | Technical Manual | Database (E/R diagram) |
| 6 | Technical Manual | Coding standards and code map |
| 7 | Project Retrospective | Part 3 title page, then Timeline, Gantt and burndown |
| 8 | Project Retrospective | Lessons learned, works cited and AI use |

**Digital submission.** The submitted ZIP is the GitHub release **v1.3.1**
(Releases → v1.3.1 → *Source code (zip)*). It holds all the source code and every
file needed to install and run the app, including the camera models. Inside it,
**START-HERE.md** gives the same step-by-step installation as Tab 1.

---

# PART 1 · USER GUIDE

**Who this part is for:** anyone who wants to install StickSmart and train with
it. No technical knowledge is needed.

**What's in it:**

- **Tab 1 · Getting started.** What StickSmart does, the words it uses, the four
  drills, and how to install and open it from the ZIP, step by step.
- **Tab 2 · Using the app.** Building a workout, training with or without the
  camera, voice control, reading your results, settings, and tasks done outside
  the app: stopping it, the phone demo, backups and fixing problems.

## Tab 1 · Getting started

*This tab explains what StickSmart is and walks you through installing it and
opening it for the first time.*

### What StickSmart does

StickSmart is a hockey training assistant for stickhandling practice, which means
controlling a puck with your stick. It plans and times your workout, tells you
what to do next, and saves your progress. Its goal is that you can practice
without stopping to touch a timer or a screen.

With the camera on, StickSmart also:

- says **"Head up"** when your head stays down toward the puck, and **"Good, eyes
  up"** when you lift it again;
- shows a **live rep counter** under the timer, such as *12 / 80 loops ·
  estimated*;
- calls out progress, such as *"10 loops down, 70 to go"* and *"Goal reached"*.

Rep counts are **estimates** from the camera. They show during the workout and
aren't saved to Progress yet.

### Words used in the app

| Word | Meaning |
|---|---|
| **Drill** | One exercise, such as *Figure Eight Control*. Each drill has instructions, a goal and a time. |
| **Rep (repetition)** | One complete movement for that drill. For example, one full figure-eight around both markers. |
| **Goal** | The number of reps you aim for, such as 80 loops. You can change it before you start. |
| **Workout** | The drills you do in one session, in order. |
| **Rest** | The timed break between two drills. There's no rest after the last drill. |
| **Guest** | You don't need an account. Your data is tied to this browser. |

### The four drills

| Drill | Focus | Default goal | What counts as one rep |
|---|---|---|---|
| Figure Eight Control | Puck control | 80 loops in 4:00 | One full figure-eight around both markers, back to the starting side. |
| Edgework Circuit | Footwork | 24 lateral cycles | From the first marker to the third and back, with the puck. |
| Quick Hands Ladder | Hand speed | 120 touches | One controlled touch across one ladder opening. |
| Head-Up Challenge | Awareness | 3:00, timed | No reps. The camera measures seconds with your head up. |

Each drill's detail page shows the equipment, how to place the markers, the
steps, and a moving diagram.

### What you need

- A Mac or Windows computer (Linux works too) with about 10 GB of free space and
  an internet connection for the first start.
- A recent browser: Chrome, Edge, Firefox or Safari.
- For camera coaching, a webcam, and 2–3 m (7–10 ft) of floor space with light
  in front of you.
- To train: a stick, a puck or training ball, and 2–4 markers such as cones or
  shoes.

### Installing StickSmart from the ZIP

These steps take about 15 minutes the first time, most of it waiting. You don't
need Python, MySQL or a compiler. One free program, **Docker Desktop**, builds
and runs everything.

**Step 1. Install Docker Desktop (one time only).**

1. Download Docker Desktop from <https://www.docker.com/products/docker-desktop/>
   (Mac with Apple chip, Mac with Intel chip, or Windows).
2. Open the downloaded file and follow the installer. On Windows, if it asks to
   turn on **WSL 2**, say yes, and restart if asked.
3. Open Docker Desktop, accept the terms, and skip signing in.
4. Wait until it says **Engine running**. Leave it open.

**Step 2. Unzip the folder.** Double-click the ZIP. Move the folder it makes
(named like `TripleThr3at-1.3.1`) to your Desktop.

**Step 3. Open a command window in the folder.**

- **Mac:** open **Terminal** (⌘ Space, type `Terminal`, Return). Type `cd` and
  one space, drag the StickSmart folder into the window, and press Return.
- **Windows:** open the folder in File Explorer, click the address bar, type
  `powershell`, and press Enter.

**Step 4. Start StickSmart.** Type this and press Return or Enter:

```
docker compose up --build
```

The first time takes about 5–10 minutes while lots of text scrolls by. It's
ready when the text stops scrolling for about 10 seconds. Leave this window
open: closing it stops StickSmart.

**Step 5. Open the app.** In your browser, go to **http://localhost:8080**.
StickSmart opens on Home as a **Guest**; there's nothing to sign up for. To
check that it's connected, click **Training**: the box at the top should say
**Database connected**. If it says **Database unavailable**, wait 10 seconds and
reload.

**Later:** to stop, press **Ctrl + C** in the command window. To start again, do
Step 3, then type `docker compose up`; it starts in under a minute.

**No installation:** the public site
<https://01101110011001010110110001100001.github.io/TripleThr3at/> runs the same
screens in your browser, with no camera and no database.

![Home screen](images/home.jpg)

## Tab 2 · Using the app

*This tab walks through one workout from start to finish, then covers settings
and the tasks you do outside the app.*

### 1. Build a workout

Open **Training**. There are three ways to make a workout:

- **Manual:** open a drill's **details** to read how it works, then press **+ Add
  drill**. Add as many as you like.
- **Preset:** **Quick Hands Builder**, a ready-made 3-drill workout of 13:30.
- **Recommended:** a workout chosen from your own saved history. It names the
  activity it's based on.

![Workout builder](images/training-builder.jpg)

### 2. Review the plan

Press **Review Workout**. For each drill you can change:

- the order (drag a row, or use the ↑ ↓ buttons);
- the duration (2–5 minutes);
- the goal (for example 80 loops);
- the rest after it (30, 45 or 60 seconds).

The panel on the right shows the total time. The workout runs exactly as shown
here.

### 3. Get ready

Press **Choose Training Mode**. The **Ready to start?** screen shows the first
drill and its goal.

- **Camera tracking** switch: turn it on for head and rep coaching. Leave it off
  for **timer-only mode**. Everything except the camera features still works.
- **Start** begins a 3-second countdown. **Skip** skips this drill.
- **Audio prompts** read the coaching out loud. **Hands-free voice** lets you say
  the commands instead of tapping.

On a phone, the Start and Skip buttons stay at the bottom of the screen, and the
page menu is hidden during the workout so the drill gets the whole screen.

### 4. Set up the camera (optional)

1. Allow the camera when the browser asks.
2. Put the camera at about waist height, 2–3 m away, facing you.
3. Step back until the checklist shows a tick for **Whole body**, **Floor
   space** and **Light**.
4. Stand tall and look at the camera until the coach says *"You're all set"*.
   This sets your **head reference**, your normal head-up position, so the app
   knows what "head down" means for you.

The camera picture is analysed on this computer and never stored. If the
checklist keeps showing a cross, do what it says: step back, add light, or move
the camera so your feet and the floor are in view. You can always switch the
camera off and keep training.

### 5. Train

During a drill you see the drill name, a large timer and, with the camera on,
the rep counter.

| Button | What it does |
|---|---|
| **Pause** | Freezes every timer. Press **Resume** to continue. |
| **Complete Drill** | Marks this drill done and moves to rest. |
| **Skip Drill** | Marks this drill skipped and moves on. |
| **End Workout** | Asks first. The timer is frozen while you decide. **Yes, end workout** goes to the summary. |

With the camera on, the coach speaks:

- *"Head up, eyes forward, not down at the puck"* when your head stays down for
  about a second. A quick glance doesn't trigger it. It speaks at most once per
  head-down.
- *"10 loops down, 70 to go"* every 10 loops or lateral cycles, and every 20
  touches in Quick Hands.
- *"Goal reached: 80 loops. Great work!"* once, at your goal.

At **Rest**, the next drill is shown with its own countdown. With **Automatically
start the next drill after rest** turned on (Profile → Settings), it starts by
itself. The rep counter starts again at 0 for each drill.

### 6. Hands-free voice (optional)

Turn on **Voice** and say **"Start"**, **"Pause"**, **"Resume"**, **"Skip"** or
**"End"**. "End" always asks for confirmation, so a misheard word never ends your
workout. Touch always works too.

Voice depends on the browser's speech recognition. It works best in Chrome. On an
iPhone, Safari stops listening on its own, especially after audio plays. Tap the
**Voice** button to turn it back on, or just use the buttons.

### 7. Summary and Progress

When the workout ends, the **Summary** shows:

- the active time and the total time, with pauses not counted;
- each drill's result: completed, partial, skipped or not started;
- with the camera, how many head-down warnings you had and how long your head was
  down.

**Progress** shows your saved workouts: the latest one, this week and the last 30
days, your streak, how your time splits across focus areas, and a recommended
next workout. Each recommendation says which of your sessions it's based on. Rep
counts show as **Not measured** here, because live estimates aren't saved yet.
"Not measured" is different from zero.

![Progress](images/progress.jpg)

### 8. Profile and Settings

| Setting | Effect |
|---|---|
| Training environment | Indoor or outdoor. Tailors the drill guidance. |
| Skill level | Changes how recommendations are worded. |
| Primary goal | Puck control, hand speed, coordination or head-up awareness. Drives recommendations. |
| Available space | Small, medium or large. Drills that need more room are flagged. |
| Large workout text | Bigger timers and text, easier to read from a distance. |
| Reduced motion | Turns off animations. |
| Audio prompts | Reads coaching out loud. |
| Automatically start the next drill | Starts the next drill when rest ends. |
| Camera tracking | The same switch as on the workout screens. |

![Profile and settings](images/profile-settings.jpg)

### Tasks outside the app

**Start and stop.** `docker compose up` starts it. **Ctrl-C** or
`docker compose down` stops it, and your data is kept. `docker compose down -v`
deletes all saved data and starts fresh.

**Use it on a phone.** Phones only allow the camera on secure (`https://`) pages.
With the phone and the computer on the same Wi-Fi (a phone hotspot works best),
run:

```bash
./scripts/phone-demo.sh
```

On the phone, open the `http://…:8081` address it prints:

1. The first time only, tap **1. Install certificate**. On an iPhone, install it
   under Settings → Profile Downloaded, then turn it on under Settings → General
   → About → Certificate Trust Settings.
2. Tap **2. Open StickSmart**.

Run `./scripts/phone-demo.sh stop` when you're done.

**Back up and restore your data.** `./scripts/backup-db.sh` saves the database to
`backups/`. `./scripts/restore-db.sh backups/<file>.sql` puts it back. Restore
asks you to type `restore` first. The README has the Windows PowerShell versions.

**Problems.**

| Problem | Fix |
|---|---|
| "Cannot connect to the Docker daemon" | Start Docker Desktop and wait until it says it's running. |
| "Port is already allocated" | Another program uses port 8000 or 8080. Close it, or restart the computer. |
| "Database unavailable" | The API is still starting. Wait a few seconds and reload. |
| Camera tracking is greyed out | Open http://localhost:8000/tracking/status. It should say `"available": true`. |
| No sound | Turn on Audio prompts, check the volume, and tap the screen once. Browsers only allow sound after a tap. |

**Privacy.** Camera frames are sent only to the StickSmart server on your own
computer. They are analysed in memory and never saved. Workouts and history are
stored in the local MySQL database, tied to an anonymous guest token.

---

# PART 2 · TECHNICAL MANUAL

**Who this part is for:** a developer or another team taking over StickSmart.
It explains what each piece does, where its code lives, and how the pieces
connect, mostly with diagrams.

**What's in it:**

- **Tab 3 · Architecture.** The system diagram, the technologies, the Docker
  services, how a camera frame is processed, and every API endpoint.
- **Tab 4 · App flow.** UML use-case and state-machine diagrams, and what each
  frontend file does.
- **Tab 5 · Database.** The E/R diagram and what each table stores.
- **Tab 6 · Coding standards.** The repository layout, the team's conventions,
  how everything was tested, and how to extend the app.

## Tab 3 · Architecture

*This tab shows the parts of StickSmart and how they talk to each other.*

![Architecture](images/manual/architecture.png)

| Part | Technology | Folder | What it handles |
|---|---|---|---|
| Browser app | HTML5, CSS, plain JavaScript (ES modules, no framework, no build step) | `frontend/` | All screens, timers, audio, voice, camera capture, and a localStorage fallback when there's no API. |
| Web server | nginx in Docker | `docker/nginx*.conf` | Serves the app on :8080 and passes `/api/*` to the API, so a phone needs only one address. Serves HTTPS on :8443 for phones. |
| API | Python 3, FastAPI, uvicorn | `backend/` | Guest identity, drills, workouts, sessions, history, and the tracking endpoints. |
| Database | MySQL 8.4 in Docker | `TT3database/`, `backend/session_migration.sql` | The schema, drill catalog seed, sessions and history. |
| Vision engine | C++20, OpenCV, ONNX Runtime, pybind11 | `TT3computervision/` | YOLOv8 pose and puck models, calibration, head pitch, training zone. Built into a Python module. |
| Rep estimates | Python | `TT3computervision/drill_tracking.py` | Turns engine measurements into loops, cycles, touches or head-up seconds for the current drill. |

**Docker Compose services** (`docker-compose.yml`):

| Service | Port | Notes |
|---|---|---|
| `db` | 3306, this computer only | Loads the schema, seed and migration on first start. Data lives in a Docker volume. |
| `api` | 8000 | Builds the C++ engine inside the image. `/health` and `/tracking/status` show its state. |
| `web` | 8080 | nginx with the `/api` proxy. |
| `web-https` | 8443, 8081 | Profile `wifi`. HTTPS for phones, using a local certificate made by `scripts/phone-demo.sh`. |
| `tunnel` | none | Profile `phone`. Optional Cloudflare quick tunnel. |

**How the browser finds the API** (`frontend/js/api.js`): on `localhost` it calls
`http://127.0.0.1:8000`. On a home-network address or a tunnel it calls
`/api` on the same origin. Anywhere else, such as GitHub Pages, it uses only
localStorage.

### Camera frame sequence

![Camera frame sequence](images/manual/tracking-sequence.png)

- The browser captures 640×480 frames and sends one JPEG at a time, at most 10
  per second. The next frame is sent only after the last reply arrives, so the
  real rate is about 4–6 frames per second on a laptop.
- `backend/tracking.py` keeps one engine per session, because the engine holds
  that player's calibration and the puck's Kalman filter. A frame that arrives
  while the last one is still being processed is dropped.
- **Head down** is the nose's height above the shoulder line, divided by the
  shoulder width. After the full-body check passes, the engine learns the
  player's own head-up value. A warning starts when the nose drops 0.30
  shoulder-widths below it, and ends when it comes back within 0.18. The two different values stop the
  warning from flickering.
- **Rep estimates** come from `DrillTracker`:
    - loops from the puck's path for Figure Eight;
    - side-to-side movement of the body for Edgework;
    - changes in the puck's direction for Quick Hands;
    - seconds with the head up for the Head-Up Challenge.
- **Puck and zone cues** are built but switched off (`ZONE_CUES = False` in
  `backend/tracking.py`) until they've been checked with a real puck.

### API endpoints

Every request except `/health`, `/drills` and `POST /guests` needs the header
`Authorization: Bearer <guest token>`. Interactive docs are at
http://localhost:8000/docs.

| Method and path | Purpose |
|---|---|
| `POST /guests` · `DELETE /guests/current` | Create a guest and return a token · delete this guest's data. |
| `GET /health` · `GET /drills` | Health check · drill catalog. |
| `POST /workouts` · `GET /workouts` · `GET`/`PUT`/`PATCH`/`DELETE /workouts/{id}` | Create, list, read, replace, rename and archive workouts. Archiving keeps history. |
| `POST /sessions/{workout_id}/start` | Start a session from a workout. Copies its drills into `session_steps`. |
| `PUT /sessions/{sid}/pause` · `resume` · `finish` · `abort` | Session lifecycle. Finishing twice returns the first result. |
| `GET /sessions/{sid}` · `GET /history` · `GET /history/summary` | One session · saved sessions · weekly and monthly totals (UTC, weeks start Monday). |
| `GET /tracking/status` | Whether the vision engine is built and available. |
| `POST`/`DELETE /sessions/{sid}/tracking` | Start or stop the camera engine for a session. Stopping returns the totals. |
| `POST /sessions/{sid}/tracking/frame?step=n` | Analyse one JPEG frame for drill `n`. Returns status, overlay, cues and the rep estimate. |

## Tab 4 · App flow

*This tab shows what a player can do (use cases) and how a workout moves from
one state to the next.*

### Use cases

![Use cases](images/manual/use-cases.png)

### The session state machine

![Session state machine](images/manual/session-states.png)

`frontend/js/session.js` owns the workout. It moves through Ready → Countdown →
Active → Rest → … → Summary. Three rules keep the summary accurate:

1. `running()` is false while the workout is paused or the End-workout question
   is open. The 1-second tick adds active or rest time only when it's true.
2. `completeDrill()` acts only in the Active phase, so a tap and the timer
   reaching zero can't both complete the same drill.
3. Calls to the API go through a queue, so "finish" can never arrive before
   "start".

When a workout ends early, the current drill counts as **partial** only if some
active time passed. **Skip** marks a drill skipped, never completed.

### Frontend modules

| File | Role |
|---|---|
| `app.js` | Router (`#/home`, `#/training`, `#/review`, `#/session`, `#/progress`, `#/profile`), rendering, updates in place. |
| `views.js` · `sessionviews.js` | HTML for every screen · the workout screens, coach panel and rep counter. |
| `session.js` | The state machine above. |
| `workout.js` · `drills.js` | The planned workout · the drill catalog, goals and per-drill settings. |
| `feedback.js` | Spoken and on-screen cues, with priorities and an iPhone-safe speech queue. |
| `voice.js` | Hands-free commands (Web Speech API). |
| `tracking.js` | Camera, frame loop, overlay drawing, rep counter and spoken rep milestones. |
| `history.js` · `api.js` · `databaseviews.js` | Saved sessions and recommendations · API client · database status. |
| `prefs.js` · `diagram.js` | Settings · animated drill diagrams. |

## Tab 5 · Database

*This tab shows the database design: the tables, how they relate, and how the
design changed during the project.*

![E/R diagram](images/manual/er-diagram.png)

The database is `hockey_training_assistant` on MySQL 8.4. It's created from
`TT3database/TT3database.sql` (schema), `TT3database/drill_catalog.sql` (seed)
and `backend/session_migration.sql` (sessions and guests).

**Tables the API uses:**

| Table | What it stores |
|---|---|
| `users` | One row per player. A guest is a user with a generated name. |
| `guest_tokens` | A SHA-256 hash of each guest's token. The token itself is never stored. |
| `skills` · `drills` | The drill catalog: four drills, each linked to a skill, with instructions and recommended reps or seconds. |
| `workouts` | A player's planned workout. Archived, never deleted, so history stays intact. |
| `workout_sets` | The drills in a workout, in order. `(workout_id, sequence_number)` is unique, so no two drills share a position. |
| `training_sessions` | One attempt at a workout: status, planned and completed count, partial, ended early, start and end times, active time in microseconds. |
| `session_steps` | A copy of the drill order at the moment the session started, so later edits to the workout can't change past results. |

**Key relationships:**

- One user has many workouts and many sessions.
- One workout can be trained many times: workout 1 → N `training_sessions`.
- A drill is defined once and used in many workouts and sessions.
- Every foreign key is `ON DELETE RESTRICT`, so nothing that history depends on
  can be deleted.
- Every query is scoped to the guest's `player_id`, so one guest can't read
  another guest's data by changing an ID.

**Reserved tables:** `repetitions`, `performance_results`, `feedback_events`,
`recommendations`, `coach_player` and `user_settings` are in the schema for
saved reps, coach access and scoring. The API doesn't use them yet. `repetitions`
is where saved rep estimates will go.

**How the design changed:** the original plan was SQLite. The team moved to MySQL
when the backend was integrated, so the API, database and tracking could run as
one Docker stack. Sessions were split from workouts (`training_sessions` and
`session_steps`) so the same workout can be repeated without overwriting earlier
results.

## Tab 6 · Coding standards and code map

*This tab shows where the code lives, the rules the team followed when writing
it, how it was tested, and how to change it.*

### Repository layout

```
frontend/          Browser app: index.html, css/styles.css, js/*.js
backend/           FastAPI app (main.py), tracking.py, database.py, tests, PERFORMANCE.md
TT3computervision/ C++ engine (*.cpp, *.hpp), CMakeLists.txt, python_bindings.cpp,
                   drill_tracking.py, models/ (yolov8n-pose.onnx, hockey-puck.onnx)
TT3database/       Schema, drill catalog seed, test queries
docker/            Dockerfiles and nginx configuration
scripts/           start-local, phone-demo, backup-db, restore-db, serve_frontend
docs/              User and technical documentation, images, this document
```

### Conventions the team followed

- **One branch and one pull request per Linear issue**, named after the issue
  (for example `TRI-12: pause-aware workout screens`). Pull requests are
  squash-merged into `main`, and merging to `main` deploys the browser app to
  GitHub Pages automatically (`.github/workflows/deploy-pages.yml`).
- **JavaScript:** ES modules, `const` and `let`, camelCase, two-space indent.
  No framework and no build step. Each module owns one concern, and each file
  starts with a comment saying what it's for. Screens are built as template
  strings, and text from users is always escaped with `escapeHtml`.
- **Python:** snake_case, type hints on data classes, SQL always parameterised
  (`%s`), never string-built. Every endpoint checks that the record belongs to
  the caller.
- **C++:** C++20, one class per file pair (`.hpp` and `.cpp`), PascalCase types,
  camelCase methods, member names ending in `_`.
- **SQL:** snake_case table and column names, explicit primary and foreign keys,
  named constraints (`fk_…`, `uq_…`).
- **Accessibility:** every control has a label, and status uses words and icons,
  not only color. The app supports a keyboard, reduced motion and large text.
- **Honesty rule:** anything the app can't measure is labelled ("estimated",
  "Not measured", "timer-only"), never shown as a made-up number or as zero.

### Testing

| Area | How it was tested | Result |
|---|---|---|
| API | `pytest backend`. The lifecycle test covers guests, workouts, sessions, finishing twice, history and data isolation. 9 tracking tests use a fake engine. | 10 passed |
| API speed | `backend/performance_test.py`, local and sequential, on a Ryzen 5 2600 with 16 GB RAM | Health 85.0 ms, drills 82.2 ms, session save 173.9 ms on average. 0 errors in 120 requests. |
| Database | `TT3database/test_database.sql` (sample queries) and `negativecontraintstest.sql` (inserts the constraints must reject) | Kept in the repo to re-run after schema changes |
| Interface | Manual checks at desktop width and at 375 × 812 phone size: routes, keyboard, drawer, pause, end confirmation, summary (`docs/accessibility-validation.md`) | No critical defects |
| Camera | Live tests on a laptop webcam: head down, head turned, recovery. Native build on macOS and in Docker. Rep counter checked with a stand-in camera. | Head-down works under supported conditions. Rep accuracy is not yet measured. |
| Install | Fresh clone, then `docker compose up --build`, then health, drills, tracking status and a frame request | Passed on macOS |
| Backup | Backup, `docker compose down -v`, restore, then the guest's data is back | Passed, including the Windows `docker compose cp` variant |
| ZIP install (Dec 9) | Downloaded the GitHub ZIP into an empty folder, built with no cache, followed START-HERE. Then 30 scripted checks (pages, API proxy, camera engine, 4 drills, workouts, sessions, pause, finish, history, guest isolation), a full workout in the browser, backup, wipe, restore and restart | Passed on macOS. Ready about 2 minutes after the command. 30 of 30 checks. A camera frame took about 100 ms. Windows and Linux not tested by the team. |

### How to extend it

- **Add a drill:** add it to `TT3database/drill_catalog.sql` and to `frontend/js/drills.js`
  (instructions, rep definition, goal). For rep estimates, add a rule in
  `drill_tracking.py`.
- **Turn on puck and zone coaching:** set `ZONE_CUES = True` in
  `backend/tracking.py` after testing with a real puck.
- **Change head-down sensitivity:** `vision_engine.cpp` (0.30 to start, 0.18 to
  end) and `headTolerance_` in `calibration.hpp`.
- **Save rep estimates:** write the final count for each drill into
  `repetitions` or `workout_sets.actual_reps` when a session finishes, then show
  it on Progress.

---

# PART 3 · PROJECT RETROSPECTIVE

**Who this part is for:** the instructor and client, and any future team. It
looks back at how the project was planned and run, and what we learned.

**What's in it:**

- **Tab 7 · Timeline.** How we worked, the milestones, the Gantt and burndown
  charts, and how our risk analysis, lifecycle model, database design and
  platform choices worked out.
- **Tab 8 · Lessons learned.** What went right, what went wrong, what we would
  do differently, next steps, and the works cited, including our use of AI.

## Tab 7 · Project retrospective: timeline

*This tab shows how the semester went: our process, the schedule, and how the
original plan held up.*

### How we worked

We used an **Agile** process, specifically **Scrum**, with one-week sprints that ran Tuesday to Tuesday, tracked as
Linear cycles 1–7. Each issue had an owner and a point estimate.

- Nela was product owner: interface, accessibility, audio, voice, recommendations
  and the demo.
- Kemuel was scrum master: database, computer vision, deployment and handoff.
- Ethan owned the backend: API, sessions, history, testing and performance.

Each Tuesday we showed Professor Huang working screens and turned his feedback
into issues for the next sprint.

**Client training.** We didn't hold a separate formal training session. Instead,
we showed Professor Huang each part working on its own during the weekly demos.
The final presentation on December 10 is his first look at the whole system
running together, and the User Guide (tabs 1–2) is the written training
material.

### Milestones

| Date | Milestone |
|---|---|
| Sep 8–15 | Client meetings and requirements |
| Oct 1 | Repository and design plan created |
| Oct 26 | First database schema and drill catalog (TRI-9) |
| Nov 3 | App shell and accessible navigation (TRI-6) |
| Nov 10 | Drill library, workout builder and pause-aware workout screens (TRI-11, TRI-12) |
| Nov 16 | Browser app deployed automatically to GitHub Pages |
| Nov 17 | Feedback, voice, settings, progress and recommendations complete. Interface sprint done. |
| Nov 30 | Camera readiness pipeline and Docker deployment baseline (TRI-15, TRI-10) |
| Dec 1 | Release v1.0.0: one-command local stack |
| Dec 2–3 | API, MySQL persistence and calibrated head-down detection integrated |
| Dec 8 | Backend report, deployment, backup and handoff closed. TRI-22 canceled. |
| Dec 9 | Camera V2, live rep estimates, phone demo, mobile workout layout, final documentation. Release v1.3.1 (final submission). |
| Dec 10 | Final presentation |

### Gantt chart

![Gantt chart](images/manual/gantt.png)

### Burndown chart

![Burndown chart](images/manual/burndown.png)

The burndown covers 162 points across 33 issues. The flat stretch from Nov 17
to Dec 1 shows that the interface was finished early while integration work was
still open. Most backend and camera issues closed together on Dec 2–3, once the
pieces finally ran as one stack.

### How the plan worked out

**Risk analysis.** Our highest risk was **puck tracking accuracy**, scored 20 of
25. **Integration issues** and **schedule delays** scored 12 each. The analysis
predicted the bottleneck well:

- The detector was buildable, but proving it reliable for a fast black puck took
  far longer. Puck and zone cues are still off.
- Integration was where the time went: the C++ engine, Python API, MySQL and the
  browser had to agree on data and timing.
- Schedule pressure showed up as the flat burndown and a heavy final week.

**Lifecycle model.** Agile (Scrum) with weekly client demos worked well for the interface:
feedback became changes within a week. It worked less well for integration,
because "Done" on one person's ticket didn't mean the whole app worked.

**Database design.** The entity design held up: users, drills, workouts and
ordered sets are still the core. Two things changed:

- SQLite became MySQL, to run in the shared Docker stack.
- We added `training_sessions` and `session_steps` when it became clear that a
  workout and an attempt at it are different things.

**Platform.** HTML5, a Python backend and a C++ engine all shipped as proposed.
The changes were:

- MySQL instead of SQLite.
- ONNX models in C++ instead of the MediaPipe and OpenCV options we first
  researched.
- Docker to make the native build installable. It was the only way a
  non-technical user could get the camera engine running.

**What we did differently from the plan, and why:**

- We narrowed the camera coaching to head position, because it was the one
  measurement we could check live.
- We replaced "reliable rep events" (TRI-22, canceled) with labelled live
  estimates, so players get rep feedback now without us claiming an accuracy we
  haven't measured.
- We added a timer-only mode, so the app is fully usable without a camera.
- We added a guest mode instead of accounts, so anyone can try it at once.

## Tab 8 · Lessons learned

*This tab sums up what went right, what went wrong, and what we would change.*

### What went right

- **A complete player journey.** You can plan, train, pause, finish and review a
  workout on a laptop or a phone, with or without the camera.
- **Clear ownership.** Each of us owned an area end to end, and one branch and
  pull request per issue kept the history readable (more than 50 commits on `main` and
  40 merged pull requests).
- **Honest measurement.** Every number the app shows is either measured or
  labelled as an estimate. Timer-only mode is a full product, not an error
  screen.
- **Installable by a non-technical user.** One Docker command builds and starts
  everything, including the C++ engine. Backup, restore and the phone demo are
  one command each, and each was tested.
- **Client feedback shaped the design.** Professor Huang asked for fewer
  interruptions and heads-up training. That led to large controls, spoken cues,
  hands-free voice, pause-aware timers and the head-down coach.

### What went wrong

- **Integration came late.** The interface was done by Nov 17, but the full stack
  first ran together on Dec 2–3. Problems only visible end to end, such as data
  formats, timing and the native build, showed up in the last two weeks.
- **Camera validation was underestimated.** A detector that returns coordinates
  isn't a tested hockey metric. Our first head-down measure fired when players
  turned their heads and missed real drops. It had to be rewritten on Dec 9 to
  compare the nose to the shoulders.
- **Rep counting came last.** The 8-point "reliable rep events" issue was
  canceled. Rep estimates arrived the day before the presentation, with no time
  to check them against hand counts.
- **Phones were harder than expected.** Phones need HTTPS for the camera and
  microphone, which meant a local certificate and a start page. iPhone speech
  recognition stops on its own.
- **Some documents drifted from the code.** Early documents kept saying SQLite
  and "reps not measured" after the code had moved on.

### What we would do differently

1. **Build one thin end-to-end slice in week one.** One drill, the API, the
   database and a camera frame, even with no real coaching. Integration problems
   would have surfaced in week one, not week seven.
2. **Collect labelled video early.** Record short clips of each drill, have a
   person mark head-down moments and count reps by hand, and test every change
   against them. That gives real accuracy numbers instead of "estimated".
3. **Make "done" mean "works in the full stack".** A ticket closes only when the
   feature runs from a fresh Docker install.
4. **Choose Docker and MySQL on day one,** instead of moving from SQLite and
   manual setup later.
5. **Test on a phone from the start.** HTTPS, screen size and voice on an
   iPhone would have shaped the layout earlier.
6. **Keep documents next to the code,** and update them in the same pull
   request as the code they describe.

### Next steps for the project

1. Check the rep estimates and head-down warnings against hand-labelled video.
2. Save each drill's rep count with the session and show it on Progress.
3. Turn on puck and zone cues after testing with a real puck.
4. Add accounts, cross-device sync and coach access. The tables already exist.

---

## Works cited and AI assistance

**AI use statement.** The team used **Claude Opus 5.5** (Anthropic), through
Claude Code, as a coding assistant from November to December 2026. It helped
write, debug and test the app's code, and helped draft this documentation, its
diagrams and the presentation slides. Commits it helped write carry a
`Co-Authored-By: Claude` line in the git history. The team reviewed, ran and
tested everything before merging, and is responsible for the final work.

- Anthropic. *Claude Opus 5.5*. Large language model, used through Claude Code
  to help write, test and document the project's code, Nov.–Dec. 2026,
  claude.com/claude-code. Accessed 9 Dec. 2026.
- Triple Thr3at. *TripleThr3at*. GitHub,
  github.com/01101110011001010110110001100001/TripleThr3at. Accessed 9 Dec. 2026.
- "Consolidated Client Meeting Notes." Senior Project, 8–15 Sept. 2026, Google
  Docs. Accessed 9 Dec. 2026.
