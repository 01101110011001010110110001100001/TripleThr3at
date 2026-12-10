// Where the API is, by how the app was opened:
//  - on this computer (localhost): straight to the API on port 8000;
//  - from a phone on the same Wi-Fi (http://192.168.x.x:8080) or through the
//    phone-demo tunnel (https://….trycloudflare.com): the Docker web server
//    passes /api on to the API, so the phone only ever talks to one address;
//  - anywhere else (GitHub Pages): there is no API, the app runs on its own.
const host = location.hostname;
const onThisComputer = ["localhost", "127.0.0.1"].includes(host);
const onHomeNetwork = /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(host) || host.endsWith(".local");
const throughTunnel = host.endsWith(".trycloudflare.com");
const API = onThisComputer ? "http://127.0.0.1:8000" : `${location.origin}/api`;
export const backendEnabled = onThisComputer || onHomeNetwork || throughTunnel;
const TOKEN_KEY = "sticksmart.guest.token";

// Sends requests to our Python backend.
// If the server rejects our guest token (401) — e.g. the database was reset or
// the token was revoked — make a fresh guest once and retry, instead of
// showing "Database unavailable" forever.
export async function request(path, method = "GET", body = null, retry = true) {
    if (!backendEnabled) throw new Error("Backend is only available in local development");
    const headers = {
        "Content-Type": "application/json"
    };

    const token = localStorage.getItem(TOKEN_KEY);

    if (token) {
        headers.Authorization = "Bearer " + token;
    }

    const response = await fetch(API + path, {
        signal: AbortSignal.timeout(10000),
        method,
        headers,
        body: body === null ? undefined : JSON.stringify(body)
    });

    if (response.status === 401 && retry && token && !path.startsWith("/guests")) {
        // Replace the token once; parallel requests wait for that same guest.
        if (pendingGuest) await pendingGuest;
        else if (localStorage.getItem(TOKEN_KEY) === token) await newGuest();
        return request(path, method, body, false);
    }

    if (!response.ok) {
        throw new Error(`${method} ${path}: ${response.status} ${await response.text()}`);
    }

    return response.json();
}

// One guest creation at a time, shared by every request that needs it.
let pendingGuest = null;

function newGuest() {
    if (!pendingGuest) {
        localStorage.removeItem(TOKEN_KEY);
        pendingGuest = request("/guests", "POST")
            .then(guest => {
                localStorage.setItem(TOKEN_KEY, guest.token);
                return guest.token;
            })
            .finally(() => { pendingGuest = null; });
    }
    return pendingGuest;
}

// Creates a guest if one doesn't already exist
export async function getGuest() {
    return localStorage.getItem(TOKEN_KEY) || newGuest();
}

export async function getDrills() {
    return request("/drills");
}

export async function getHistory() {
    await getGuest();
    return request("/history");
}
// Saves the selected workout to MySQL
export async function saveWorkout(title, steps) {
    await getGuest();

    return request("/workouts", "POST", {
        title,
        steps
    });
}

// Starts a new training session
export async function startSession(workoutId) {
    return request(`/sessions/${workoutId}/start`, "POST");
}

// Updates the current session
export async function updateSession(sessionId, action, body = null) {
    return request(`/sessions/${sessionId}/${action}`, "PUT", body);
}

// Gets the player's training totals
export async function getSummary(period = "week") {
    await getGuest();

    return request(`/history/summary?period=${period}`);
}

export async function resetGuest() {
    if (localStorage.getItem(TOKEN_KEY)) {
        try {
            await request("/guests/current", "DELETE");
        } catch (error) {
            // A token the server no longer knows is already "revoked".
            if (!/: 401 /.test(error.message)) throw error;
        }
        localStorage.removeItem(TOKEN_KEY);
    }
}

// --- Live camera tracking (backend/tracking.py) ---------------------------

// Is the vision engine built and loaded on this backend?
export async function getTrackingStatus() {
    return request("/tracking/status");
}

export async function startTracking(sessionId) {
    return request(`/sessions/${sessionId}/tracking`, "POST");
}

export async function stopTracking(sessionId) {
    return request(`/sessions/${sessionId}/tracking`, "DELETE");
}

// One camera frame (a JPEG blob). Not through request(): the body is an image,
// and a stale token here means tracking must be started again, not a new guest.
export async function sendTrackingFrame(sessionId, jpeg, step = 0) {
    const response = await fetch(`${API}/sessions/${sessionId}/tracking/frame?step=${step}`, {
        signal: AbortSignal.timeout(5000),
        method: "POST",
        headers: {
            "Content-Type": "image/jpeg",
            Authorization: "Bearer " + (localStorage.getItem(TOKEN_KEY) || "")
        },
        body: jpeg
    });
    if (!response.ok) {
        const error = new Error(`POST frame: ${response.status}`);
        error.status = response.status;
        throw error;
    }
    return response.json();
}
