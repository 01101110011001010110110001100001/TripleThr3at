import sys
from pathlib import Path
from typing import Any

import numpy as np

from drill_tracking import DrillTracker


# Project directories
ROOT = Path(__file__).resolve().parent
BUILD_DIR = ROOT / "build" / "python"
MODELS_DIR = ROOT / "models"

# Default model paths
POSE_MODEL = MODELS_DIR / "yolov8n-pose.onnx"
PUCK_MODEL = MODELS_DIR / "hockey-puck.onnx"

# Locate compiled C++ module
if str(BUILD_DIR) not in sys.path:
    sys.path.insert(0, str(BUILD_DIR))

try:
    import triplethr3at_cv

except ImportError as error:
    raise ImportError(
        "Could not load TripleThr3at C++ module. "
        "Make sure Python bindings are compiled."
    ) from error


class CVEngine:

    # Initialize computer vision engine
    def __init__(
        self,
        pose_model_path: str | Path = POSE_MODEL,
        puck_model_path: str | Path = PUCK_MODEL
    ):

        self._drill_tracker = None
        pose_model = Path(pose_model_path).resolve()
        puck_model = Path(puck_model_path).resolve()

        # Validate model files
        if not pose_model.is_file():
            raise FileNotFoundError(
                f"Pose model not found: {pose_model}"
            )

        if not puck_model.is_file():
            raise FileNotFoundError(
                f"Puck model not found: {puck_model}"
            )

        # Initialize existing C++ engine
        self._engine = triplethr3at_cv.VisionEngine(
            str(pose_model),
            str(puck_model)
        )

        if not self._engine.puck_model_available():
            raise RuntimeError(
                "Hockey puck model failed to load."
            )

    # Process a NumPy BGR camera frame
    def process_frame(
        self,
        frame: np.ndarray
    ) -> dict[str, Any]:

        if not isinstance(frame, np.ndarray):
            raise TypeError(
                "Frame must be a NumPy array."
            )

        return self._with_drill(self._engine.process_frame(frame))

    # Process JPEG or PNG image bytes
    def process_encoded_frame(
        self,
        image: bytes
    ) -> dict[str, Any]:

        if not isinstance(image, bytes):
            raise TypeError(
                "Encoded frame must contain bytes."
            )

        if not image:
            raise ValueError(
                "Encoded frame cannot be empty."
            )

        return self._with_drill(self._engine.process_encoded_frame(
            image
        ))

    # Process frame with visual tracking overlays
    def process_frame_with_overlay(
        self,
        frame: np.ndarray
    ) -> dict[str, Any]:

        if not isinstance(frame, np.ndarray):
            raise TypeError(
                "Frame must be a NumPy array."
            )

        result = self._engine.process_frame_with_overlay(
            frame
        )
        self._with_drill(result["measurements"])
        return result

    # Retrieve latest computer vision measurements
    def get_measurements(self) -> dict[str, Any]:

        result = self._engine.measurements()
        if self._drill_tracker is not None:
            result["drill_tracking"] = self._drill_tracker.snapshot()
        return result

    # Retrieve pose measurements
    def get_pose(self) -> dict[str, Any]:

        return self.get_measurements()["pose"]

    # Retrieve puck measurements
    def get_puck(self) -> dict[str, Any]:

        return self.get_measurements()["puck"]

    # Retrieve calibration measurements
    def get_calibration(self) -> dict[str, Any]:

        return self.get_measurements()["calibration"]

    # Retrieve training zone measurements
    def get_zone(self) -> dict[str, Any]:

        return self.get_measurements()["zone"]

    # Retrieve performance measurements
    def get_performance(self) -> dict[str, Any]:

        return self.get_measurements()["performance"]

    # Retrieve head tracking measurements
    def get_head_tracking(self) -> dict[str, Any]:

        return self.get_measurements()["head_tracking"]

    # Check calibration status
    def is_calibrated(self) -> bool:

        return self._engine.is_calibrated()

    # Check puck model availability
    def puck_model_available(self) -> bool:

        return self._engine.puck_model_available()

    # Reset tracking and calibration
    def reset(self) -> None:

        self._engine.reset()
        self._drill_tracker = None

    # Optional drill tracking; existing callers remain unchanged.
    def start_drill(self, drill, target_reps=None, target_seconds=240):
        self._drill_tracker = DrillTracker(drill, target_reps, target_seconds)

    def pause_drill(self, paused=True):
        if self._drill_tracker is not None:
            self._drill_tracker.pause(paused)

    def get_drill_tracking(self):
        return self._drill_tracker.snapshot() if self._drill_tracker else None

    def _with_drill(self, measurements):
        if self._drill_tracker is not None:
            measurements["drill_tracking"] = self._drill_tracker.update(measurements)
        return measurements

    # Retrieve engine status
    def get_status(self) -> dict[str, Any]:

        measurements = self.get_measurements()

        return {
            "initialized": True,
            "engine_version": triplethr3at_cv.__version__,
            "schema_version": triplethr3at_cv.SCHEMA_VERSION,
            "puck_model_available": self.puck_model_available(),
            "calibrated": measurements["calibration"]["calibrated"],
            "pose_detected": measurements["pose"]["detected"],
            "puck_detected": measurements["puck"]["detected"],
            "puck_tracking_state": measurements["puck"]["tracking_state"],
            "zone_status": measurements["zone"]["status"],
            "fps": measurements["performance"]["fps"]
        }


# Create an independent computer vision session
def create_engine(
    pose_model_path: str | Path = POSE_MODEL,
    puck_model_path: str | Path = PUCK_MODEL
) -> CVEngine:

    return CVEngine(
        pose_model_path,
        puck_model_path
    )