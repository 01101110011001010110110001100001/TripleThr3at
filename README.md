# TripleThr3at
Web based hockey training assistant using computer vision and performance tracking.

## Project layout
- `frontend/` — Web app (HTML5 + CSS + vanilla JS). App shell and navigation. See [frontend/README.md](frontend/README.md).
- `TT3database/` — MySQL schema, seed data, and query/test scripts. See [TT3database/README.md](TT3database/README.md).
- `backend/` — Python FastAPI + MySQL API (guests, workouts, sessions, history). See [backend/README.md](backend/README.md).
- `scripts/` — one-command local setup and start (Mac/Linux `.sh`, Windows `.ps1`).

## Running the frontend
See [docs/running-the-frontend.md](docs/running-the-frontend.md). Quick start:
```bash
python3 -m http.server 8080 --directory frontend
```
Then open <http://localhost:8080>. Without the backend the app works fully and
saves progress in the browser.

## Running with the database (backend + MySQL)
Needs MySQL 8 running and Python 3.9+. From the repo root:
```bash
./scripts/setup-db.sh
```
The first run creates `.env` with an empty MySQL password. If your MySQL root
user has a password, set `DB_PASSWORD` in `.env` and run it again. It never drops
an existing database, so it is safe to rerun. Then:
```bash
./scripts/start-local.sh
```
This starts the API on <http://127.0.0.1:8000> and the app on
<http://localhost:8080> (the app **must** be on port 8080, the only origin the API
accepts). Ctrl-C stops both. On Windows use `scripts\setup-db.ps1` and
`scripts\start-local.ps1`.

If MySQL or the API is down, the app keeps working: the Training and Progress
pages show **"Database unavailable · Local features still work"** and sessions are
saved in the browser. The live site below never uses the database.

## Live site
Deployed via GitHub Pages (auto-deploys on every push to `main`):
<https://01101110011001010110110001100001.github.io/TripleThr3at/>

To point a custom domain at it, see [docs/custom-domain-setup.md](docs/custom-domain-setup.md).

## Documentation
- [User guide](docs/user-guide.md) — setup, terms, building a workout, training, progress, settings, and limits.
- [Demo script](docs/demo-script.md) — full end-to-end demonstration walkthrough.
- Feature notes: [live feedback](docs/live-feedback.md) · [hands-free controls](docs/hands-free-controls.md) · [settings & profile](docs/settings-and-profile.md) · [progress & recommendations](docs/progress-and-recommendations.md) · [tracking validation](docs/tracking-validation.md).
- [Accessibility & acceptance validation](docs/accessibility-validation.md) — final GUI validation results (keyboard, glove-use, colour-blind cues).

