## Compiling and Running the Computer Vision Engine

The computer vision engine must be compiled locally before
running the application or integrating it with the Python backend.

### 1. Prerequisites

Make sure the following dependencies are installed:

- C++20 compatible compiler
- Python 3.10 or newer (3.11 recommended)
- CMake 3.18 or newer
- OpenCV
- ONNX Runtime
- Pybind11
- NumPy

### 2. Navigate to the Computer Vision Directory

```bash
cd TT3computervision
```

### 3. Install Native Dependencies (macOS)

Using Homebrew:

```bash
brew install cmake pkgconf opencv onnxruntime
```

### 4. Set Up the Python Environment

```bash
conda create -n tt3-yolo python=3.11 -y
conda activate tt3-yolo
```

Install the required Python packages:

```bash
python -m pip install -r requirements.txt
```

### 5. Configure CMake

```bash
cmake -S . -B build \
    -DCMAKE_BUILD_TYPE=Release \
    -DBUILD_PYTHON_BINDINGS=ON \
    -DCMAKE_EXPORT_COMPILE_COMMANDS=ON \
    -DPython_EXECUTABLE="$(which python)" \
    -Dpybind11_DIR="$(python -m pybind11 --cmakedir)"
```

This configures the C++ compiler, locates the required
dependencies, enables Python bindings, and prepares the
project for compilation.

### 6. Compile the Project

```bash
cmake --build build -j 2
```

After successful compilation, the build directory will
contain the C++ executable and Python extension module.

### 7. Run the Standalone C++ Application

```bash
./build/pose_tracking
```

This launches the webcam and displays player tracking,
puck tracking, calibration, and computer vision overlays.

### 8. Run the Python Integration Test

```bash
python test_integration.py
```

This verifies that the Python interface can successfully
communicate with the compiled C++ computer vision engine.

### 9. Verify Python Backend Integration

```bash
python -c "from cv_engine import CVEngine; engine = CVEngine(); print(engine.get_status())"
```

If successful, the engine will initialize both ONNX models
and return its current status.

---

## Recompiling After Code Changes

Whenever changes are made to C++ source or header files,
recompile the project:

```bash
cmake --build build -j 2
```

Then restart the application:

```bash
python test_integration.py
```

Changes made exclusively to Python files do not normally
require recompiling the C++ engine.

---

## Application Controls

| Key | Action |
|---|---|
| R | Reset calibration and tracking |
| Q | Exit application |
| ESC | Exit application |

---

## Compilation Notes

- Always activate the Python environment before compiling.
- Use Release mode for better inference performance.
- Both ONNX models must exist inside the models directory.
- The build directory is generated automatically.
- Compiled binaries are excluded from GitHub.
- Each developer must compile the engine on their own machine.
- Python bindings must be rebuilt if the Python version changes.
- The current build has been tested on Apple Silicon macOS.
- Windows and Linux may require additional configuration.