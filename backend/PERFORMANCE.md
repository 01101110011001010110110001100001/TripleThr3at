# StickSmart Backend Performance Testing

**Date:** November 30, 2026

## Testing Environment

- Operating system: Windows
- CPU: AMD Ryzen 5 2600 Six-Core Processor
- GPU: NVIDIA GeForce RTX 3060
- RAM: 16
- Backend: Python and FastAPI
- Database: MySQL
- Testing library: HTTPX
- Environment: Localhost

## Testing Method

I created a Python script that sends multiple requests to the backend and measures how long each request takes to complete. The script calculates the average, median, minimum, and maximum response times.

## Results

| Endpoint | Requests | Average | Median | Min | Max |
|---|---:|---:|---:|---:|---:|
| Health | 50 | 85.00 ms | 81.87 ms | 80.79 ms | 139.30 ms |
| Drills | 50 | 82.21 ms | 81.82 ms | 80.69 ms | 86.56 ms |
| Session saving | 20 | 173.90 ms | 169.33 ms | 165.92 ms | 215.91 ms |

All 120 measured requests completed without an HTTP error.

## Observations

The health and drill endpoints both averaged under 100 milliseconds. Saving sessions took slightly longer, which is expected since it involves additional database operations.

The results show that the backend responds reasonably quickly during local testing.

## Limitations

Testing was performed locally with sequential requests rather than multiple concurrent users. The session-saving tests used synthetic workouts. Production performance may differ.

Camera processing and technique feedback were not benchmarked because the current implementation uses timer-based training. Formal performance thresholds have not yet been established.

## Reproducing the Test

Start the FastAPI server and run `backend/performance_test.py` using the project's Python virtual environment.