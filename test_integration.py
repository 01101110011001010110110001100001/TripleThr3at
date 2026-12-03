import json
import subprocess
import shutil

import cv2
import numpy as np

from cv_engine import CVEngine


def main():

    # Initialize computer vision engine
    engine = CVEngine()

    print("Python integration started.")
    print("Module version:", engine.get_status()["engine_version"])

    if not engine.puck_model_available():
        raise RuntimeError("Puck model failed to load.")

    print("Both models loaded successfully.")

    # Test NumPy frame processing
    test_frame = np.zeros(
        (720, 1280, 3),
        dtype=np.uint8
    )

    measurements = engine.process_frame(test_frame)

    assert measurements["frame_width"] == 1280
    assert measurements["frame_height"] == 720
    assert not measurements["puck"]["detected"]

    json.dumps(measurements, allow_nan=False)

    print("NumPy frame test passed.")
    print("JSON serialization test passed.")

    # Test head tracking measurements
    assert "head_tracking" in measurements

    head = measurements["head_tracking"]

    assert not head["available"]
    assert not head["warning_active"]
    assert not head["audio_warning"]

    print("Head tracking integration test passed.")

    # Test invalid frame handling
    try:
        engine.process_frame(
            np.zeros((100, 100), dtype=np.uint8)
        )

    except ValueError:
        print("Invalid frame test passed.")

    else:
        raise AssertionError("Invalid frame accepted.")

    # Test encoded browser camera frames
    success, encoded = cv2.imencode(".jpg", test_frame)

    assert success

    measurements = engine.process_encoded_frame(
        encoded.tobytes()
    )

    assert measurements["frame_width"] == 1280
    assert measurements["frame_height"] == 720

    json.dumps(measurements, allow_nan=False)

    print("Encoded frame test passed.")

    # Reset before live camera testing
    engine.reset()

    camera = cv2.VideoCapture(0)

    if not camera.isOpened():
        raise RuntimeError("Could not open camera.")

    camera.set(cv2.CAP_PROP_FRAME_WIDTH, 1280)
    camera.set(cv2.CAP_PROP_FRAME_HEIGHT, 720)

    window = "TripleThr3at - Python Integration"

    cv2.namedWindow(window, cv2.WINDOW_NORMAL)

    frame_count = 0

    # Initialize non-blocking audio feedback
    speech = None
    say = shutil.which("say")

    if say is None:
        print("Audio warning unavailable on this system.")

    print("Live camera started.")
    print("Face the camera with your head up for calibration.")
    print("Press R to reset.")
    print("Press Q to quit.")

    try:

        while True:

            success, frame = camera.read()

            if not success:
                break

            # Process camera frame through CVEngine
            result = engine.process_frame_with_overlay(
                frame
            )

            measurements = result["measurements"]
            annotated_frame = result["frame"]

            # Retrieve head tracking measurements
            head = measurements["head_tracking"]

            # Play audio without blocking camera processing
            if (
                head["audio_warning"]
                and say is not None
                and (
                    speech is None
                    or speech.poll() is not None
                )
            ):

                speech = subprocess.Popen(
                    [say, "Keep your head up"]
                )

            # Stop audio when the warning is no longer active
            if (
                not head["warning_active"]
                and speech is not None
                and speech.poll() is None
            ):

                speech.terminate()
                speech.wait()
                speech = None

            frame_count += 1

            # Display measurements periodically
            if frame_count % 30 == 0:

                json.dumps(
                    measurements,
                    allow_nan=False
                )

                print("\n--- CV Measurements ---")

                print(
                    "FPS:",
                    measurements["performance"]["fps"]
                )

                print(
                    "Pose detected:",
                    measurements["pose"]["detected"]
                )

                print(
                    "Left knee:",
                    measurements["pose"]["left_knee_angle"]
                )

                print(
                    "Puck state:",
                    measurements["puck"]["tracking_state"]
                )

                print(
                    "Puck position:",
                    measurements["puck"]["position"]
                )

                print(
                    "Calibrated:",
                    measurements["calibration"]["calibrated"]
                )

                print(
                    "Training zone:",
                    measurements["zone"]["status"]
                )

                # Display head tracking measurements
                print(
                    "Head calibrated:",
                    head["calibrated"]
                )

                print(
                    "Head state:",
                    head["state"]
                )

                print(
                    "Head confidence:",
                    head["confidence"]
                )

                print(
                    "Head pitch ratio:",
                    measurements["pose"]["head_pitch_ratio"]
                )

                print(
                    "Head pitch difference:",
                    head["pitch_delta"]
                )

                print(
                    "Head down duration (ms):",
                    head["head_down_duration_ms"]
                )

                print(
                    "Head warning active:",
                    head["warning_active"]
                )

                # Display inference performance
                print(
                    "Pose inference (ms):",
                    measurements["performance"]["pose_inference_ms"]
                )

                print(
                    "Puck inference (ms):",
                    measurements["performance"]["puck_inference_ms"]
                )

                print(
                    "Total processing (ms):",
                    measurements["performance"]["total_processing_ms"]
                )

            cv2.imshow(window, annotated_frame)

            key = cv2.waitKey(1) & 0xFF

            if key in (ord("r"), ord("R")):

                # Stop audio before resetting calibration
                if speech is not None:

                    if speech.poll() is None:
                        speech.terminate()
                        speech.wait()

                    speech = None

                engine.reset()

                print("Tracking reset.")
                print("Face the camera with your head up.")

            if key in (ord("q"), ord("Q"), 27):
                break

    finally:

        # Stop remaining audio before closing
        if speech is not None and speech.poll() is None:
            speech.terminate()
            speech.wait()

        camera.release()
        cv2.destroyAllWindows()


if __name__ == "__main__":
    main()