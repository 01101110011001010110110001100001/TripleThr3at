import httpx
import time
import statistics

BASE = "http://127.0.0.1:8000"

# Test each endpoint 50 times
with httpx.Client(base_url=BASE) as client:
    for endpoint in ["/health", "/drills"]:
        times = []

        for i in range(50):
            start = time.perf_counter()

            response = client.get(endpoint)
            response.raise_for_status()

            elapsed = (time.perf_counter() - start) * 1000
            times.append(elapsed)

        print("\nEndpoint:", endpoint)
        print("Requests:", len(times))
        print("Average:", round(statistics.mean(times), 2), "ms")
        print("Median:", round(statistics.median(times), 2), "ms")
        print("Minimum:", round(min(times), 2), "ms")
        print("Maximum:", round(max(times), 2), "ms")
        # Test how long it takes to save a session
with httpx.Client(base_url=BASE) as client:
    response = client.post("/guests")
    response.raise_for_status()

    token = response.json()["token"]
    headers = {"Authorization": "Bearer " + token}

    drills = client.get("/drills").json()

    workout = client.post(
        "/workouts",
        headers=headers,
        json={
            "title": "Performance Test",
            "steps": [{
                "drill_id": drills[0]["drill_id"],
                "target_seconds": 30
            }]
        }
    )

    workout.raise_for_status()
    workout_id = workout.json()["workout_id"]

    times = []

    for i in range(20):
        session = client.post(
            f"/sessions/{workout_id}/start",
            headers=headers
        )

        session.raise_for_status()
        session_id = session.json()["session_id"]

        start = time.perf_counter()

        response = client.put(
            f"/sessions/{session_id}/finish",
            headers=headers,
            json={"completed_count": 1}
        )

        response.raise_for_status()

        elapsed = (time.perf_counter() - start) * 1000
        times.append(elapsed)

    print("\nSession Saving Performance")
    print("Requests:", len(times))
    print("Average:", round(statistics.mean(times), 2), "ms")
    print("Median:", round(statistics.median(times), 2), "ms")
    print("Minimum:", round(min(times), 2), "ms")
    print("Maximum:", round(max(times), 2), "ms")