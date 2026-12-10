# START HERE: run StickSmart on your own computer

This folder is the complete StickSmart app: every file and all the source code.
You don't need to install Python, MySQL or a compiler. One free program,
**Docker Desktop**, builds and runs everything for you.

Time needed: about 15 minutes the first time, most of it waiting. You need
about **10 GB of free disk space** and an internet connection for the first start.

---

## Step 1. Install Docker Desktop (one time only)

1. Go to <https://www.docker.com/products/docker-desktop/> and download Docker
   Desktop for your computer (Mac with Apple chip, Mac with Intel chip, or
   Windows).
2. Open the downloaded file and follow the installer.
   - **Windows:** if it asks to turn on **WSL 2**, say yes, and restart the
     computer if it asks.
3. Open **Docker Desktop**. Accept the terms. You can skip signing in.
4. Wait until Docker Desktop says **Engine running** (bottom-left corner). Leave
   it open.

## Step 2. Unzip the folder

1. Double-click the ZIP file. You get a folder named like `TripleThr3at-1.3.0`.
2. Move that folder somewhere easy to find, such as your **Desktop**.

## Step 3. Open a command window in the folder

**Mac:**
1. Open **Terminal** (press ⌘ Space, type `Terminal`, press Return).
2. Type `cd` and **one space**. Don't press Return yet.
3. Drag the StickSmart folder from Finder into the Terminal window. Its location
   appears after `cd `.
4. Press **Return**.

**Windows:**
1. Open the StickSmart folder in File Explorer.
2. Click the address bar at the top, type `powershell`, and press **Enter**. A
   blue or black window opens, already in the right folder.

## Step 4. Start StickSmart

Type this exactly, then press Return (Mac) or Enter (Windows):

```
docker compose up --build
```

- **The first time takes about 5–10 minutes.** Lots of text scrolls by while it
  downloads the database and builds the camera engine. That's normal.
- It's ready when the text **stops scrolling** for about 10 seconds. Then go
  to Step 5.
- **Leave this window open** while you use the app. Closing it stops StickSmart.

## Step 5. Open the app

Open **Chrome** (or Edge, Firefox or Safari) and go to:

> **http://localhost:8080**

StickSmart opens on the **Home** page. To check that everything is connected,
click **Training**: the box at the top should say **Database connected**. If it
says **Database unavailable**, wait 10 seconds and reload the page.

To try a workout: **Training → Quick Hands Builder → Review Workout → Choose
Training Mode → Start.** To use the camera, turn on **Camera tracking** on that
screen and allow the camera when the browser asks.

## Stopping and starting again

- **To stop:** click the command window and press **Ctrl + C**. Your workouts
  are kept.
- **To start again later:** do Step 3 again, then type `docker compose up`. It
  starts in under a minute.
- **To erase all saved data and start fresh:** `docker compose down -v`

## If something goes wrong

| What you see | What to do |
|---|---|
| `Cannot connect to the Docker daemon` or `docker: command not found` | Docker Desktop isn't running. Open it, wait for **Engine running**, and try again. |
| `port is already allocated` | Another program is using port 8000 or 8080. Restart the computer, open Docker Desktop, and try again. |
| The page doesn't load at localhost:8080 | The first start isn't finished. Wait until the text stops scrolling, then reload. |
| **Database unavailable** on the page | The app is still starting. Wait 10 seconds and reload. |
| Camera tracking can't be turned on | Open <http://localhost:8000/tracking/status>. It should say `"available": true`. If not, stop with Ctrl + C and run `docker compose up --build` again. |
| No sound | Check the volume, turn on **Audio prompts** in Profile, and click the page once. Browsers only play sound after a click. |

More help: the **User Guide** is in `docs/project-documentation.md`, and the
README covers everything else, including running it on a phone.
