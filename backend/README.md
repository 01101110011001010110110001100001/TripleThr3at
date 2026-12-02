# StickSmart Backend

## Overview

The backend for StickSmart is built using Python, FastAPI, and MySQL. Its main purpose is to handle workouts, training sessions, guest users, and saved progress.

I wanted to keep the backend fairly simple while making sure it could communicate with the frontend without interfering with the features that were already working.

## What's Implemented

- MySQL database connection
- Guest authentication without needing an account
- Drill catalog retrieval
- Creating, loading, updating, renaming, and deleting custom workouts
- Starting, pausing, resuming, and finishing training sessions
- Saving completed and unfinished sessions
- Weekly and monthly training statistics
- Training history
- Guest data reset
- Frontend and backend integration
- Automated API testing
- Backend performance testing

## Getting Started

### Quick start (scripts)

Needs MySQL 8 running and Python 3.9 or newer. From the main project folder:

| | Mac / Linux | Windows (PowerShell) |
|---|---|---|
| 1. Set up the database (safe to rerun, never drops data) | `./scripts/setup-db.sh` | `powershell -ExecutionPolicy Bypass -File scripts\setup-db.ps1` |
| 2. Start API (:8000) + app (:8080) | `./scripts/start-local.sh` | `powershell -ExecutionPolicy Bypass -File scripts\start-local.ps1` |

The first database run creates `.env` with an empty MySQL password; if your MySQL root user has one, set `DB_PASSWORD` in `.env` and run it again. The steps below are the same setup done by hand.

On Mac, replace `py` with `python3` and `.\backend\.venv\Scripts\python.exe` with `backend/.venv/bin/python` in the commands below.


### 1. Set Up the Database

Open MySQL Workbench and connect to your local MySQL server.

Make sure the `hockey_training_assistant` database exists, then run:

```sql
backend/session_migration.sql
```

If the drill catalog is empty, make sure to seed it using the drill catalog SQL file.

Do not rerun the original database creation script on an existing database, since it can delete existing data.

### 2. Set Up the Environment

Copy `backend/.env.example` into the main project folder and rename the copy to `.env`.

Enter your local MySQL connection information and password.

Do not upload the `.env` file to GitHub.

### 3. Install the Dependencies

Open a terminal in the main project folder and run:

```powershell
py -m venv backend/.venv
```

Then install the required Python libraries:

```powershell
.\backend\.venv\Scripts\python.exe -m pip install -r backend/requirements.txt
```

You only need to do this during the initial setup.

### 4. Start the Backend

From the main project folder, run:

```powershell
.\backend\.venv\Scripts\python.exe -m uvicorn backend.main:app --reload
```

The backend should now be running at:

http://127.0.0.1:8000

You can also access Swagger at:

http://127.0.0.1:8000/docs

Swagger is useful for testing individual API endpoints without having to use the frontend.

### 5. Start the Frontend

Open a second terminal and run:

```powershell
py -m http.server 8080 --directory frontend
```

Open the following address in your browser:

http://localhost:8080

Keep both terminals running while using the application.

## How Everything Works

### Guest Users

Users don't need to create an account to use StickSmart. The backend generates a unique guest token that allows users to access their own workouts and training history.

Guest users cannot access another guest's private data just by changing a player ID.

Resetting guest data removes local progress and revokes the current guest token. Previous database records are retained, but the old token can no longer access them.

### Custom Workouts

Users can create custom workouts using drills from the existing drill catalog.

Workouts can be saved, loaded, updated, renamed, or deleted through the training page.

Deleted workouts are archived rather than completely removed from the database. This allows previous training sessions and statistics to remain intact.

### Training Sessions

Each training session has its own ID, which allows the same workout to be completed multiple times without overwriting previous results.

The backend keeps track of:

- When a session starts and ends
- Pausing and resuming
- Completed drills
- Planned drills
- Unpaused session time
- Total elapsed time
- Whether the session ended early

Repeated completion requests return the existing result instead of creating duplicate results.

### Progress Tracking

The progress page retrieves saved training sessions directly from MySQL.

Users can view their weekly and monthly statistics, completed drills, and recent training history.

Weekly and monthly totals use UTC calendar boundaries, with weeks starting on Monday.

The original localStorage functionality is still available so the frontend demo can work without the backend running.

## API Endpoints

Some of the main endpoints are listed below.

| Method | Endpoint | Purpose |
| GET | `/health` | Check if the backend is running |
| GET | `/drills` | Retrieve available drills |
| POST | `/guests` | Create a guest |
| DELETE | `/guests/current` | Revoke guest access |
| POST | `/workouts` | Create a workout |
| GET | `/workouts` | Retrieve saved workouts |
| GET | `/workouts/{id}` | Retrieve a specific workout |
| PUT | `/workouts/{id}` | Update a workout |
| DELETE | `/workouts/{id}` | Archive a workout |
| POST | `/sessions/{workout_id}/start` | Start a training session |
| PUT | `/sessions/{id}/pause` | Pause a session |
| PUT | `/sessions/{id}/resume` | Resume a session |
| PUT | `/sessions/{id}/finish` | Finish a session |
| PUT | `/sessions/{id}/abort` | End a session early |
| GET | `/history` | Retrieve training history |
| GET | `/history/summary` | Retrieve progress totals |

Private endpoints require a guest bearer token. The frontend handles this automatically.

## Testing

Make sure the backend is running before executing the tests.

Run the automated API test using:

```powershell
.\backend\.venv\Scripts\python.exe -m pytest backend/test_api.py -q
```

The test creates temporary guest identities and test workout records to check the backend functionality. Only run it against a development database.

I also tested the frontend by completing workouts through the website and checking that the results appeared in MySQL and on the progress page.

## Performance Testing

To run the performance test:

```powershell
.\backend\.venv\Scripts\python.exe backend/performance_test.py
```

These were the results from my local testing:

| Endpoint | Requests | Average Response Time |
|---|---:|---:|
| Health check | 50 | 85.00 ms |
| Drill catalog | 50 | 82.21 ms |
| Session saving | 20 | 173.90 ms |

All 120 measured requests completed successfully.

More detailed results and information about the testing environment can be found in `PERFORMANCE.md`.

## Current Limitations

The backend currently uses timer-based training rather than camera-based tracking.

Repetition counts and accuracy measurements are left unmeasured instead of being filled with inaccurate data.

Unpaused session time includes rest and preparation. The frontend also uses accelerated timers for demonstration purposes, so demo results should not be treated as actual exercise duration.

Account registration, cross-device synchronization, and camera tracking are not implemented yet.

The GitHub Pages version can run the frontend demo, but GitHub Pages cannot host the Python backend. The backend currently needs to be run locally.

## Future Improvements

- Account registration and login
- Camera-based repetition tracking
- Technique and accuracy feedback
- More personalized training recommendations
- Online backend hosting
- Additional automated testing

## Final Notes

The main goal of this backend was to get the frontend, API, and database communicating properly while keeping the existing StickSmart features working.

The core workout and session functionality is implemented, and end-to-end session saving has been tested successfully. The project also has a working guest system, saved workouts, and database-backed progress tracking.

There is still room for improvement, especially with camera tracking, deployment, and additional testing, but the current backend provides a foundation for those features without needing to start over.