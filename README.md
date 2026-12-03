# TripleThr3at | Computer Vision Engine

The computer vision engine for StickSmart, a hockey training
application that uses real-time player and puck tracking to
evaluate technique, monitor performance, and provide feedback.

Built with C++20 for performance and integrated with Python
through Pybind11 for backend communication.

---

## Features

### Player Tracking
- Real-time human pose detection using 17 body keypoints.
- Knee and elbow angle measurements.
- Stance width and torso angle measurements.
- Body positioning and head orientation tracking.
- Confidence-based measurement validation.

### Puck Tracking
- Custom-trained YOLOv8 hockey puck detection model.
- Puck position, speed, velocity, and direction.
- Real-time trajectory visualization.
- Kalman filter prediction during temporary occlusion.

### Calibration and Training Zone
- Automatic player calibration.
- Lighting, body visibility, and floor space validation.
- Measurements normalized to player body height.
- Dynamic training zone generation.
- Player and puck boundary detection.

### Head-Up Feedback (Experimental)
- Head orientation estimation using facial keypoints.
- Neutral head position calibration.
- Transparent red warning overlay.
- "Keep your head up" audio feedback support.
- Head-down duration tracking.

---

## Technology Stack

| Technology | Purpose |
|---|---|
| C++20 | Core computer vision engine |
| OpenCV | Image processing and visualization |
| ONNX Runtime | Machine learning inference |
| YOLOv8 | Player and puck detection |
| Kalman Filter | Puck position prediction |
| Pybind11 | C++ to Python integration |
| Python | Backend communication |
| NumPy | Image and numerical processing |
| CMake | Build system |

---

## System Architecture

```mermaid
flowchart TD
    A[Camera Input] --> B[C++ Vision Engine]
    B --> C[Pose Tracking]
    B --> D[Puck Tracking]
    B --> E[Calibration and Training Zone]
    B --> F[Head Tracking]
    C --> G[CV Measurements]
    D --> G
    E --> G
    F --> G
    G --> H[Python Bindings]
    H --> I[FastAPI Backend]
    I --> J[Frontend]
    I --> K[MySQL Database]
```

The computer vision engine processes camera frames and
returns structured measurements. The backend uses these
measurements for workout evaluation, feedback, and
database storage.

---

## Project Structure

```text
TT3computervision/
├── models/
│   ├── hockey-puck.onnx
│   └── yolov8n-pose.onnx
│
├── main.cpp
├── calibration.cpp
├── calibration.hpp
├── cv_measurments.hpp
├── pose_tracking.cpp
├── pose_tracking.hpp
├── puck_tracking.cpp
├── puck_tracking.hpp
├── training_zone.cpp
├── training_zone.hpp
├── vision_engine.cpp
├── vision_engine.hpp
├── python_bindings.cpp
├── cv_engine.py
├── test_integration.py
├── prepare_puck_dataset.py
├── CMakeLists.txt
├── requirements.txt
├── .gitignore
└── README.md
```

### Core Components

| Component | Responsibility |
|---|---|
| Pose Tracking | Player detection and body measurements |
| Puck Tracking | Puck detection, movement, and prediction |
| Calibration | Establishes player reference measurements |
| Training Zone | Monitors player and puck boundaries |
| Vision Engine | Coordinates all CV components |
| CV Measurements | Defines structured measurement data |
| Python Bindings | Exposes C++ functionality to Python |
| CV Engine (Python) | Provides the backend integration interface |
| Integration Test | Tests the engine using a live camera |

---

## Machine Learning Models

### Human Pose Model

`models/yolov8n-pose.onnx`

A YOLOv8 Nano Pose model used to detect players and
identify 17 body keypoints for posture and movement
analysis.

### Hockey Puck Model

`models/hockey-puck.onnx`

A custom-trained YOLOv8 model specifically trained
to detect hockey pucks.

| Training Parameter | Value |
|---|---|
| Base Model | YOLOv8 Nano |
| Epochs | 30 |
| Image Size | 640 x 640 |
| Batch Size | 4 |
| Classes | 1 (Hockey Puck) |
| Export Format | ONNX |

Both models run through ONNX Runtime. PyTorch and
Ultralytics are not required for normal inference.

Model usage and redistribution are subject to the
applicable licenses.

---

## Installation

### 1. Install Native Dependencies

For macOS using Homebrew:

```bash
brew install cmake pkgconf opencv onnxruntime
```

### 2. Create a Python Environment

```bash
conda create -n tt3-yolo python=3.11 -y
conda activate tt3-yolo
```

### 3. Install Python Dependencies

```bash
python -m pip install -r requirements.txt
```

### 4. Configure the Project

Run from the computer vision directory:

```bash
cmake -S . -B build \
    -DCMAKE_BUILD_TYPE=Release \
    -DBUILD_PYTHON_BINDINGS=ON \
    -DCMAKE_EXPORT_COMPILE_COMMANDS=ON \
    -DPython_EXECUTABLE="$(which python)" \
    -Dpybind11_DIR="$(python -m pybind11 --cmakedir)"
```

### 5. Compile

```bash
cmake --build build -j 2
```

The project is currently developed and tested on
Apple Silicon macOS. Other operating systems may
require additional build configuration.

---

## Running the Application

### Standalone C++ Application

```bash
./build/pose_tracking
```

### Python Integration Test

```bash
python test_integration.py
```

Both applications use the default webcam.

| Keyboard Control | Action |
|---|---|
| R | Reset calibration and tracking |
| Q | Exit application |
| ESC | Exit application |

For calibration, stand in front of the camera with
your entire body visible and sufficient lighting.

---

## Python Integration

The `cv_engine.py` file provides the interface between
the C++ computer vision engine and the Python backend.

### Initialize the Engine

```python
from cv_engine import CVEngine

engine = CVEngine()
```

### Process a Frame

```python
measurements = engine.process_frame(frame)
```

Frames must be NumPy arrays containing 8-bit BGR
image data with the shape `(height, width, 3)`.

### Process an Encoded Image

```python
measurements = engine.process_encoded_frame(image_bytes)
```

### Process a Frame with Overlays

```python
result = engine.process_frame_with_overlay(frame)

measurements = result["measurements"]
annotated_frame = result["frame"]
```

### Available Methods

| Method | Description |
|---|---|
| process_frame() | Process a camera frame |
| process_encoded_frame() | Process encoded image bytes |
| process_frame_with_overlay() | Return measurements and visualizations |
| get_measurements() | Retrieve all measurements |
| get_pose() | Retrieve player measurements |
| get_puck() | Retrieve puck measurements |
| get_calibration() | Retrieve calibration data |
| get_zone() | Retrieve training zone data |
| get_head_tracking() | Retrieve head orientation data |
| get_performance() | Retrieve FPS and inference times |
| get_status() | Retrieve engine status |
| is_calibrated() | Check calibration status |
| puck_model_available() | Check puck model availability |
| reset() | Reset the engine |

---

## Measurement Output

The engine returns JSON-compatible measurements
organized into the following categories:

| Category | Data |
|---|---|
| pose | Body keypoints, joint angles, stance, posture |
| puck | Position, velocity, speed, trajectory |
| calibration | Player reference and calibration status |
| zone | Player and puck boundary status |
| head_tracking | Head orientation and warnings |
| performance | FPS and inference processing times |

Individual measurements include availability,
confidence, and value.

Example:

```json
{
    "available": true,
    "confidence": 0.92,
    "value": 115.4
}
```

When a measurement cannot be reliably calculated:

```json
{
    "available": false,
    "confidence": 0.0,
    "value": null
}
```

The backend should always check measurement
availability before evaluating player performance.

---

## Supported Training Exercises

| Exercise | Computer Vision Measurements |
|---|---|
| Edgework Circuit | Knee angles, stance width, body positioning |
| Figure Eight Control | Puck trajectory, position, direction |
| Quick Hands Ladder | Puck speed, velocity, direction changes |
| Head Up Challenge | Head orientation, warning duration, puck control |

The CV engine provides the measurements required
to support these exercises. Workout scoring and
repetition counting are handled through backend
integration.

---

## Backend Integration Guidelines

- Create one CVEngine instance per training session.
- Reuse the engine when processing consecutive frames.
- Process frames in chronological order.
- Keep each user's calibration and tracking separate.
- Avoid blocking the FastAPI asynchronous event loop.
- Validate incoming images before processing.
- Check measurement availability and confidence.
- Store relevant workout summaries in MySQL.
- Reset calibration when starting a new session.

The CV engine does not directly communicate with
the database.

---

## Performance

The engine uses lightweight ONNX models, native C++
processing, optimized image preprocessing, and
configurable inference threads.

Current local testing achieves approximately 6–8 FPS
on Apple Silicon hardware.

Inference threads can be configured using:

```bash
TT3_POSE_THREADS=2 TT3_PUCK_THREADS=2 python test_integration.py
```

Performance varies depending on hardware and
inference configuration.

---

## Current Development Status

| Component | Status |
|---|---|
| Human Pose Tracking | Implemented |
| Body Measurements | Implemented |
| Hockey Puck Detection | Implemented |
| Puck Prediction | Implemented |
| Player Calibration | Implemented |
| Training Zone | Implemented |
| Python Bindings | Locally Tested |
| Python Integration | Locally Tested |
| Performance Monitoring | Implemented |
| Head-Down Detection | Experimental |
| Visual and Audio Warnings | Validation Pending |
| Performance Optimization | In Progress |
| FastAPI Integration | Integration Testing Pending |
| Frontend Integration | Integration Testing Pending |

---

## Known Limitations

- Measurements are based on two-dimensional images.
- Physical puck speed and distance require additional
  spatial calibration.
- Poor lighting and occlusion can reduce accuracy.
- Fast puck movement may exceed the current frame rate.
- Predicted puck positions are estimates.
- Head orientation does not directly measure eye gaze.
- Head-down detection requires further validation.
- Full exercise-specific validation is pending.

---

## Future Improvements

- Increase frame processing speed.
- Investigate hardware-accelerated inference.
- Improve fast-moving puck detection.
- Improve head-down detection accuracy.
- Complete frontend audio feedback.
- Validate measurements using labeled hockey videos.
- Complete backend and frontend integration.

---

## Project Information

**Project:** TripleThr3at / StickSmart

**Component:** Computer Vision Engine

**Primary Language:** C++20

**Backend Interface:** Python / FastAPI

**Database:** MySQL

