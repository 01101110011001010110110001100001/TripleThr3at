# The StickSmart API with Kem's vision engine built in, so camera tracking works
# on any machine that runs Docker (Mac, Windows, Linux; Intel or ARM). Built by
# docker-compose.yml; see the README's "Run it with Docker".
FROM python:3.13-slim-trixie

# The engine's C++ build tools, OpenCV and ONNX Runtime, all from Debian.
RUN apt-get update \
 && apt-get install -y --no-install-recommends build-essential cmake libopencv-dev libonnxruntime-dev \
 && rm -rf /var/lib/apt/lists/*

WORKDIR /app
COPY backend/requirements.txt backend/requirements.txt
RUN pip install --no-cache-dir -r backend/requirements.txt numpy pybind11==3.1.0

COPY TT3computervision TT3computervision
RUN cmake -S TT3computervision -B TT3computervision/build \
      -DCMAKE_BUILD_TYPE=Release \
      -DBUILD_PYTHON_BINDINGS=ON \
      -DPython_EXECUTABLE="$(which python)" \
 && cmake --build TT3computervision/build --target triplethr3at_cv -j "$(nproc)"

COPY backend backend

EXPOSE 8000
CMD ["python", "-m", "uvicorn", "backend.main:app", "--host", "0.0.0.0", "--port", "8000", "--log-level", "warning"]
