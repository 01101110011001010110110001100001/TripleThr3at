# StickSmart (TripleThr3at)

A web-based hockey training assistant. StickSmart guides and times your
stickhandling workouts and saves your progress. With your camera on, it watches
your form live, tells you out loud when your head drops toward the puck, and
estimates your reps as you go.

It's made of:
- a browser app (HTML, CSS, vanilla JavaScript),
- a Python API (FastAPI) with a MySQL database,
- a C++ computer-vision engine (OpenCV + ONNX Runtime, YOLOv8 pose and puck
  models) that the API runs on the camera's frames.

**Try it without installing anything:**
<https://01101110011001010110110001100001.github.io/TripleThr3at/>. The live site is the
browser app on its own: workouts and progress work and are saved in your browser,
but there's no camera tracking.

**New here? Open [START-HERE.md](START-HERE.md)** for step-by-step setup from the ZIP, with no
technical knowledge needed.

---

## Run it on your machine (Mac, Windows, Linux)

The full app, camera tracking included, starts with one command through Docker.
Nothing else is needed: no Python, MySQL or C++ compiler.

1. **Install [Docker Desktop](https://www.docker.com/products/docker-desktop/)**
   and start it. (Linux: Docker Engine with the Compose plugin.)
2. **Get the code:**
   ```bash
   git clone https://github.com/01101110011001010110110001100001/TripleThr3at.git
   cd TripleThr3at
   ```
   Or on GitHub: **Code → Download ZIP**, unzip it, and open a terminal in the
   folder (Windows: PowerShell).
3. **Start it:**
   ```bash
   docker compose up --build
   ```
   The first run takes about 3–5 minutes: it downloads MySQL and compiles the
   vision engine. Later runs start in seconds.
4. **Open <http://localhost:8080>** once the terminal goes quiet.

To stop it, press **Ctrl-C**, or run `docker compose down`. Your saved workouts
are kept. To start over with an empty database, run `docker compose down -v`.

### Using camera tracking

1. Allow the camera when the browser asks. Use Chrome, Edge, Firefox or Safari,
   on `localhost` as above.
2. Turn **Camera tracking** on, either in **Profile → Settings** or with the
   switch on any workout screen.
3. Stand 2–3 m back so your whole body and some floor are in frame, with the
   light in front of you.
4. Look at the camera when the coach asks, until it says *"You're all set"*.

From then on, keeping your head down for about a second gets *"Head up — eyes
forward"*. The summary counts the warnings. Frames are analysed on your machine
and never stored.

### Troubleshooting

| Problem | Fix |
| --- | --- |
| `Cannot connect to the Docker daemon` | Start Docker Desktop and wait until it says it's running. |
| `port is already allocated` (8000 or 8080) | Something else uses that port: stop it, or stop a `./scripts/start-local.sh` that's still running. |
| The app says **Database unavailable** | The API is still starting: wait a few seconds and reload. |
| Camera tracking is off or greyed out | Check the API at <http://localhost:8000/tracking/status>; it should say `"available": true`. |
| The coach keeps naming a setup problem | Do what it says: step back, add light, or move the camera so your feet and the floor are in view. |

### Demo on a phone

Phones only allow the camera and microphone on trusted `https://` pages, so a
phone can't use `http://localhost`. With Docker running:

```bash
./scripts/phone-demo.sh
```

It prints a link to open on the phone. Everything works through it: saving,
Progress, camera tracking and voice. Stand the phone 2–3 m away and allow the
camera. Close the link after the demo:

```bash
./scripts/phone-demo.sh stop
```

The script tries two kinds of link:

- **First, a Cloudflare link** (`https://….trycloudflare.com`). It works on any
  network with no setup, but Cloudflare's free links are rate-limited and are
  sometimes refused. While it's open, anyone with the link can use the app, and
  frames pass through Cloudflare.
- **If Cloudflare refuses, a Wi-Fi link** (`https://<your computer's IP>:8443`).
  It needs no outside service, and you can ask for it directly with
  `./scripts/phone-demo.sh wifi`. The phone must be on the same Wi-Fi as the
  computer, or the computer on the phone's hotspot. School and public Wi-Fi
  often keep devices apart, so use the hotspot there. The phone has to trust
  the computer once. The script prints the steps: open
  `http://<IP>:8081`, install the profile, then on iPhone turn it on in
  *Settings → General → About → Certificate Trust Settings*. Each computer makes
  its own certificate in `docker/certs/`, which is never committed.

**Rep estimates:** with camera tracking on, a live rep counter shows under
the drill timer (for example *"12 / 80 loops · estimated"*). The coach calls out
progress every 10 loops or lateral cycles and every 20 touches, for example
*"10 loops down, 70 to go"*, and says *"Goal reached"* at the target. The counts
are Kemuel's estimates from the camera (`TT3computervision/drill_tracking.py`)
and aren't saved to Progress yet. Add `?reps=0` to the address to hide them, for
example `http://localhost:8080/?reps=0#/home`.

### Backing up and restoring the database

Back up before anything risky, such as `docker compose down -v`, a database
change, or a new release. With the app running:

```bash
./scripts/backup-db.sh
```

This saves the whole database (workouts, sessions, guests, drills) to
`backups/sticksmart-<date>-<time>.sql`. To roll back to that backup:

```bash
./scripts/restore-db.sh backups/sticksmart-<date>-<time>.sql
```

The restore **replaces** the current database, so anything saved after the
backup is lost. It asks you to type `restore` first, refuses cut-off or foreign
files, and ends by printing how many drills, workouts and sessions it restored.
Both scripts work with Docker, or with your own MySQL (settings from `.env`)
when Docker isn't running. `backups/` is git-ignored: backups hold users' data,
so never commit or share them.

**Windows (PowerShell, Docker):** the same backup and restore, as commands:

```powershell
mkdir -Force backups
docker compose exec db sh -c 'MYSQL_PWD="$MYSQL_ROOT_PASSWORD" mysqldump -uroot --single-transaction --routines --triggers --add-drop-database --databases hockey_training_assistant > /tmp/backup.sql'
docker compose cp db:/tmp/backup.sql backups/sticksmart.sql
```

```powershell
docker compose cp backups/sticksmart.sql db:/tmp/restore.sql
docker compose exec db sh -c 'MYSQL_PWD="$MYSQL_ROOT_PASSWORD" mysql -uroot < /tmp/restore.sql'
```

**Tested (Dec 8, 2026, Docker on macOS):**
1. Made a workout and started a session.
2. Backed up.
3. Made a second workout.
4. Wiped the database with `docker compose down -v` and started it again. The
   guest's login was gone (401).
5. Restored.

The same guest could log in again, and the first workout and session were back.
The workout made after the backup was gone, as expected. The Windows commands
above were run the same way and gave the same result.

---

## Other ways to run it

### The browser app only (no Docker, no database)

Needs Python 3, which Mac and Linux have; on Windows install it from
[python.org](https://www.python.org/downloads/).

```bash
python3 scripts/serve_frontend.py
```

(Windows: `py scripts\serve_frontend.py`.) Then open <http://localhost:8080>.
Everything but camera tracking works, saved in the browser. More options:
[docs/running-the-frontend.md](docs/running-the-frontend.md).

### Running with the database (backend + MySQL)

Without Docker, using your own MySQL 8 and Python 3.10+:

```bash
./scripts/setup-db.sh
./scripts/start-local.sh
```

On Windows, run `scripts\setup-db.ps1` and `scripts\start-local.ps1` instead.

- The first run creates `.env` with an empty MySQL password. If your MySQL root
  user has a password, set `DB_PASSWORD` in `.env` and run it again.
- Setup never drops an existing database.
- The API runs on <http://127.0.0.1:8000> and the app on <http://localhost:8080>.
  The app must be on port 8080, the only origin the API accepts.
- Camera tracking works this way only once the vision engine is built on that
  machine (on a Mac it then runs on Apple's Neural Engine, about 10× faster). See
  [backend/README.md → Camera Tracking](backend/README.md). The start script says
  whether it's ready.

If MySQL or the API is down, the app keeps working: it shows **"Database
unavailable · Local features still work"** and saves sessions in the browser.

---

## Project layout

```
frontend/            the browser app: HTML5, CSS, vanilla JS, no build step       → frontend/README.md
backend/             FastAPI + MySQL API: guests, workouts, sessions, history,
                     camera tracking (tracking.py)                                → backend/README.md
TT3computervision/   the C++ vision engine: pose, puck, training zone, head
                     tracking, calibration; Python bindings; models/ (ONNX)      → TT3computervision/README.md
TT3database/         MySQL schema, drill catalog seed, query and test scripts    → TT3database/README.md
docker/              the API's image (builds the vision engine on Linux)
docker-compose.yml   the full app in one command: database, API, browser app
scripts/             running without Docker: setup and start (.sh Mac/Linux, .ps1 Windows)
docs/                user guide, demo script, feature notes, validation results
.github/workflows/   deploys frontend/ to GitHub Pages on every push to main
```

## Tests

With the app running (Docker or `start-local`), from the repo root:

```bash
backend/.venv/bin/python -m pytest backend
```

(Windows: `backend\.venv\Scripts\python -m pytest backend`.) This runs:
- `test_tracking.py`: the camera-cue logic against a fake engine, with no
  database needed;
- `test_api.py`: the API end to end against the running API.

The Python environment is created by `./scripts/start-local.sh`, or by hand with
`python3 -m venv backend/.venv` and `backend/.venv/bin/pip install -r backend/requirements.txt`.

## Documentation

- **[Project documentation](docs/project-documentation.md)**: the binder's User
  Guide, Technical Manual (architecture, UML, E/R diagram, coding standards) and
  Project Retrospective (Gantt and burndown charts).
- [User guide](docs/user-guide.md): setup, terms, building a workout, training,
  progress, settings and limits.
- [Demo script](docs/demo-script.md): the presentation walkthrough, camera
  tracking included.
- Feature notes: [live feedback](docs/live-feedback.md) ·
  [hands-free controls](docs/hands-free-controls.md) ·
  [settings & profile](docs/settings-and-profile.md) ·
  [progress & recommendations](docs/progress-and-recommendations.md) ·
  [tracking validation](docs/tracking-validation.md).
- [Accessibility & acceptance validation](docs/accessibility-validation.md): the
  final GUI validation results (keyboard, glove use, colour-blind cues).
- To point a custom domain at the live site:
  [docs/custom-domain-setup.md](docs/custom-domain-setup.md).

## AI assistance

Parts of this project's code, tests and documentation were written with help
from **Claude Opus 5.5** (Anthropic), used through Claude Code, in November and
December 2026. Commits it helped write carry a `Co-Authored-By: Claude` line.
The team reviewed and tested all of it before merging.

Anthropic. *Claude Opus 5.5*. Large language model, Nov.–Dec. 2026,
claude.com/claude-code. Accessed 9 Dec. 2026.
