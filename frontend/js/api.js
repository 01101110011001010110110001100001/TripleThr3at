const API = "http://127.0.0.1:8000";
export const backendEnabled = ["localhost", "127.0.0.1"].includes(location.hostname);
const TOKEN_KEY = "sticksmart.guest.token";

// Sends requests to our Python backend
export async function request(path, method = "GET", body = null) {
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

    if (!response.ok) {
        throw new Error(`${method} ${path}: ${response.status} ${await response.text()}`);
    }

    return response.json();
}

// Creates a guest if one doesn't already exist
export async function getGuest() {
    let token = localStorage.getItem(TOKEN_KEY);

    if (!token) {
        const guest = await request("/guests", "POST");
        token = guest.token;
        localStorage.setItem(TOKEN_KEY, token);
    }

    return token;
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
        await request("/guests/current", "DELETE");
        localStorage.removeItem(TOKEN_KEY);
    }
}
