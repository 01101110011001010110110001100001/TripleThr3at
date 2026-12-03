#include <pybind11/pybind11.h>
#include <pybind11/numpy.h>
#include <pybind11/stl.h>

#include <opencv2/opencv.hpp>

#include <string>
#include <mutex>
#include <stdexcept>
#include <cstdint>
#include <limits>
#include <cmath>
#include <type_traits>

#include "vision_engine.hpp"
#include "cv_measurments.hpp"

namespace py = pybind11;

using namespace std;

// Convert finite numeric values into Python objects
py::object numberToPython(float value)
{
    if (!std::isfinite(value)) {
        return py::none();
    }

    return py::float_(value);
}

// Convert OpenCV point
py::dict pointToDict(const cv::Point2f& point)
{
    py::dict result;

    result["x"] = numberToPython(point.x);
    result["y"] = numberToPython(point.y);

    return result;
}

// Convert bounding box
py::dict boundingBoxToDict(const cv::Rect2f& box)
{
    py::dict result;

    result["x"] = numberToPython(box.x);
    result["y"] = numberToPython(box.y);
    result["width"] = numberToPython(box.width);
    result["height"] = numberToPython(box.height);

    return result;
}

// Convert numeric and boolean measurements
template <typename T>
py::dict measurementToDict(
    const Measurement<T>& measurement
)
{
    py::dict result;

    bool available = measurement.available();

    if constexpr (std::is_floating_point_v<T>) {

        if (available &&
            !std::isfinite(measurement.value.value())) {

            available = false;
        }
    }

    result["available"] = available;

    result["confidence"] = available
        ? numberToPython(measurement.confidence)
        : py::object(py::float_(0.0));

    if (available) {

        result["value"] =
            py::cast(measurement.value.value());

    } else {

        result["value"] = py::none();
    }

    return result;
}

// Convert position and velocity measurements
py::dict pointMeasurementToDict(
    const Measurement<cv::Point2f>& measurement
)
{
    py::dict result;

    bool available = measurement.available();

    if (available) {

        const auto& point = measurement.value.value();

        available =
            std::isfinite(point.x) &&
            std::isfinite(point.y);
    }

    result["available"] = available;

    result["confidence"] = available
        ? numberToPython(measurement.confidence)
        : py::object(py::float_(0.0));

    if (available) {

        result["value"] =
            pointToDict(measurement.value.value());

    } else {

        result["value"] = py::none();
    }

    return result;
}

// Convert body keypoint
py::dict keypointToDict(const BodyKeypoint& keypoint)
{
    py::dict result;

    bool visible =
        keypoint.visible &&
        std::isfinite(keypoint.position.x) &&
        std::isfinite(keypoint.position.y);

    result["visible"] = visible;

    result["confidence"] =
        numberToPython(keypoint.confidence);

    if (visible) {

        result["position"] =
            pointToDict(keypoint.position);

    } else {

        result["position"] = py::none();
    }

    return result;
}

// Convert pose measurements
py::dict poseToDict(const PoseMeasurements& pose)
{
    py::dict result;

    result["detected"] = pose.detected;

    result["confidence"] =
        numberToPython(pose.confidence);

    if (pose.detected) {

        result["bounding_box"] =
            boundingBoxToDict(pose.boundingBox);

    } else {

        result["bounding_box"] = py::none();
    }

    // COCO body keypoint names
    const char* keypointNames[17] = {

        "nose",
        "left_eye",
        "right_eye",
        "left_ear",
        "right_ear",
        "left_shoulder",
        "right_shoulder",
        "left_elbow",
        "right_elbow",
        "left_wrist",
        "right_wrist",
        "left_hip",
        "right_hip",
        "left_knee",
        "right_knee",
        "left_ankle",
        "right_ankle"
    };

    py::dict keypoints;

    for (int i = 0; i < 17; ++i) {

        keypoints[keypointNames[i]] =
            keypointToDict(pose.keypoints[i]);
    }

    result["keypoints"] = keypoints;

    // Joint measurements
    result["left_knee_angle"] =
        measurementToDict(pose.leftKneeAngle);

    result["right_knee_angle"] =
        measurementToDict(pose.rightKneeAngle);

    result["left_elbow_angle"] =
        measurementToDict(pose.leftElbowAngle);

    result["right_elbow_angle"] =
        measurementToDict(pose.rightElbowAngle);

    // Stance measurements
    result["stance_width_pixels"] =
        measurementToDict(pose.stanceWidthPixels);

    result["normalized_stance_width"] =
        measurementToDict(pose.normalizedStanceWidth);

    // Body orientation
    result["torso_angle"] =
        measurementToDict(pose.torsoAngle);

    result["head_tilt_angle"] =
        measurementToDict(pose.headTiltAngle);

    // Head orientation measurement
    result["head_pitch_ratio"] =
        measurementToDict(pose.headPitchRatio);

    result["body_center"] =
        pointMeasurementToDict(pose.bodyCenter);

    return result;
}

// Convert calibration measurements
py::dict calibrationToDict(
    const CalibrationMeasurements& calibration
)
{
    py::dict result;

    result["calibrated"] =
        calibration.calibrated;

    result["full_body_visible"] =
        calibration.fullBodyVisible;

    result["sufficient_floor_space"] =
        calibration.sufficientFloorSpace;

    result["lighting_acceptable"] =
        calibration.lightingAcceptable;

    if (calibration.calibrated) {

        result["reference_body_height"] =
            numberToPython(
                calibration.referenceBodyHeight
            );

    } else {

        result["reference_body_height"] =
            py::none();
    }

    result["average_brightness"] =
        numberToPython(
            calibration.averageBrightness
        );

    result["frame_width"] =
        calibration.frameSize.width;

    result["frame_height"] =
        calibration.frameSize.height;

    result["feedback"] =
        calibration.feedback;

    // Independent head calibration
    result["head_calibrated"] =
        calibration.neutralHeadPitchRatio.available();

    result["neutral_head_pitch_ratio"] =
        measurementToDict(
            calibration.neutralHeadPitchRatio
        );

    return result;
}

// Convert zone status
string zoneStatusToString(ZoneStatus status)
{
    switch (status) {

        case ZoneStatus::Waiting:
            return "waiting";

        case ZoneStatus::Unknown:
            return "unknown";

        case ZoneStatus::Inside:
            return "inside";

        case ZoneStatus::Outside:
            return "outside";

        default:
            return "unknown";
    }
}

// Convert training zone measurements
py::dict zoneToDict(const ZoneMeasurements& zone)
{
    py::dict result;

    result["initialized"] =
        zone.initialized;

    result["status"] =
        zoneStatusToString(zone.status);

    result["confidence"] =
        numberToPython(zone.confidence);

    py::list corners;

    for (const auto& corner : zone.corners) {

        py::dict point;

        point["x"] = corner.x;
        point["y"] = corner.y;

        corners.append(point);
    }

    result["corners"] = corners;

    result["player_inside"] =
        measurementToDict(zone.playerInside);

    result["puck_inside"] =
        measurementToDict(zone.puckInside);

    result["predicted_puck_inside"] =
        measurementToDict(zone.predictedPuckInside);

    return result;
}

// Convert puck tracking state
string puckStateToString(PuckTrackingState state)
{
    switch (state) {

        case PuckTrackingState::Detected:
            return "detected";

        case PuckTrackingState::Predicted:
            return "predicted";

        case PuckTrackingState::Lost:
            return "lost";

        default:
            return "lost";
    }
}

// Convert puck measurements
py::dict puckToDict(const PuckMeasurements& puck)
{
    py::dict result;

    result["detected"] =
        puck.detected;

    result["confidence"] =
        numberToPython(puck.confidence);

    result["tracking_state"] =
        puckStateToString(puck.trackingState);

    if (puck.detected ||
        puck.predictedPosition.available()) {

        result["bounding_box"] =
            boundingBoxToDict(puck.boundingBox);

    } else {

        result["bounding_box"] = py::none();
    }

    // Confirmed measurements
    result["position"] =
        pointMeasurementToDict(puck.position);

    result["velocity"] =
        pointMeasurementToDict(puck.velocity);

    result["speed_pixels_per_second"] =
        measurementToDict(
            puck.speedPixelsPerSecond
        );

    result["normalized_speed"] =
        measurementToDict(puck.normalizedSpeed);

    result["direction_degrees"] =
        measurementToDict(puck.directionDegrees);

    // Predicted measurements
    result["predicted_position"] =
        pointMeasurementToDict(
            puck.predictedPosition
        );

    result["missed_frames"] =
        puck.missedFrames;

    result["prediction_age_ms"] =
        numberToPython(puck.predictionAgeMs);

    // Confirmed puck trajectory
    py::list trajectory;

    for (const auto& point : puck.trajectory) {

        if (std::isfinite(point.x) &&
            std::isfinite(point.y)) {

            trajectory.append(pointToDict(point));
        }
    }

    result["trajectory"] = trajectory;

    return result;
}

// Convert performance measurements
py::dict performanceToDict(
    const PerformanceMeasurements& performance
)
{
    py::dict result;

    result["fps"] =
        numberToPython(performance.fps);

    result["pose_inference_ms"] =
        numberToPython(performance.poseInferenceMs);

    result["puck_inference_ms"] =
        numberToPython(performance.puckInferenceMs);

    result["total_processing_ms"] =
        numberToPython(performance.totalProcessingMs);

    return result;
}

// Convert head tracking and warning measurements
py::dict headTrackingToDict(
    const HeadTrackingMeasurements& head,
    const CalibrationMeasurements& calibration
)
{
    py::dict result;

    const bool available =
        head.headDown.available();

    result["available"] = available;

    result["calibrated"] =
        calibration.neutralHeadPitchRatio.available();

    result["confidence"] = available
        ? numberToPython(head.headDown.confidence)
        : py::object(py::float_(0.0));

    // Determine current head orientation
    if (available) {

        const bool down =
            head.headDown.value.value();

        result["head_down"] = down;

        result["state"] =
            down ? "down" : "up";

    } else {

        result["head_down"] = py::none();

        result["state"] = "unknown";
    }

    // Difference from neutral head orientation
    result["pitch_delta"] =
        measurementToDict(head.pitchDelta);

    // Continuous head-down duration
    result["head_down_duration_ms"] =
        head.durationMs;

    // Visual and audio warning signals
    result["warning_active"] =
        head.warningActive;

    result["audio_warning"] =
        head.audioWarning;

    return result;
}

// Convert complete computer vision measurements
py::dict measurementsToDict(
    const CVMeasurements& measurements
)
{
    py::dict result;

    result["schema_version"] = "1.0";

    result["timestamp_ms"] =
        measurements.timestampMs;

    result["frame_width"] =
        measurements.frameWidth;

    result["frame_height"] =
        measurements.frameHeight;

    result["pose"] =
        poseToDict(measurements.pose);

    result["calibration"] =
        calibrationToDict(
            measurements.calibration
        );

    result["zone"] =
        zoneToDict(measurements.zone);

    result["puck"] =
        puckToDict(measurements.puck);

    result["performance"] =
        performanceToDict(
            measurements.performance
        );

    // Include head tracking measurements
    result["head_tracking"] =
        headTrackingToDict(
            measurements.headTracking,
            measurements.calibration
        );

    return result;
}

// Convert Python NumPy image into OpenCV frame
cv::Mat numpyToFrame(const py::array& image)
{
    // Require uint8 image data
    if (!image.dtype().is(
            py::dtype::of<uint8_t>())) {

        throw invalid_argument(
            "Frame must use uint8 data."
        );
    }

    // Require a three-channel image
    if (image.ndim() != 3 ||
        image.shape(2) != 3) {

        throw invalid_argument(
            "Expected BGR frame with shape (H, W, 3)."
        );
    }

    // Validate image dimensions
    if (image.shape(0) <= 0 ||
        image.shape(1) <= 0) {

        throw invalid_argument(
            "Frame cannot be empty."
        );
    }

    if (image.shape(0) >
            numeric_limits<int>::max() ||

        image.shape(1) >
            numeric_limits<int>::max()) {

        throw invalid_argument(
            "Frame dimensions exceed supported limits."
        );
    }

    // Support non-contiguous NumPy arrays
    auto contiguousImage =
        py::array_t<
            uint8_t,
            py::array::c_style
        >::ensure(image);

    if (!contiguousImage) {

        throw invalid_argument(
            "Could not convert frame."
        );
    }

    py::buffer_info buffer =
        contiguousImage.request();

    cv::Mat frame(
        static_cast<int>(buffer.shape[0]),
        static_cast<int>(buffer.shape[1]),
        CV_8UC3,
        buffer.ptr
    );

    // Own frame memory before releasing Python GIL
    return frame.clone();
}

// Convert OpenCV frame into NumPy image
py::array_t<uint8_t> frameToNumpy(
    const cv::Mat& frame
)
{
    if (frame.empty() ||
        frame.type() != CV_8UC3) {

        throw invalid_argument(
            "Expected a valid BGR frame."
        );
    }

    py::array_t<uint8_t> image({

        static_cast<py::ssize_t>(frame.rows),

        static_cast<py::ssize_t>(frame.cols),

        static_cast<py::ssize_t>(3)
    });

    py::buffer_info buffer = image.request();

    cv::Mat output(
        frame.rows,
        frame.cols,
        CV_8UC3,
        buffer.ptr
    );

    frame.copyTo(output);

    return image;
}

// Python wrapper for existing C++ VisionEngine
class PythonVisionEngine
{
public:

    PythonVisionEngine(
        const string& poseModelPath,
        const string& puckModelPath
    )
        : engine_(
            poseModelPath,
            puckModelPath
        )
    {
    }

    // Process frame and return measurements
    py::dict processFrame(
        const py::array& image
    )
    {
        cv::Mat frame = numpyToFrame(image);

        CVMeasurements measurements;

        {
            py::gil_scoped_release release;

            lock_guard<mutex> lock(mutex_);

            measurements =
                engine_.processFrame(frame);
        }

        return measurementsToDict(measurements);
    }

    // Process frame and return annotated image
    py::dict processFrameWithOverlay(
        const py::array& image
    )
    {
        cv::Mat frame = numpyToFrame(image);

        CVMeasurements measurements;

        {
            py::gil_scoped_release release;

            lock_guard<mutex> lock(mutex_);

            measurements =
                engine_.processFrame(frame);

            engine_.draw(frame);
        }

        py::dict result;

        result["measurements"] =
            measurementsToDict(measurements);

        result["frame"] =
            frameToNumpy(frame);

        return result;
    }

    // Process encoded JPEG or PNG camera frame
    py::dict processEncodedFrame(
        const py::bytes& image
    )
    {
        string data = image;

        if (data.empty()) {

            throw invalid_argument(
                "Encoded frame cannot be empty."
            );
        }

        if (data.size() >
            static_cast<size_t>(
                numeric_limits<int>::max()
            )) {

            throw invalid_argument(
                "Encoded frame is too large."
            );
        }

        CVMeasurements measurements;

        {
            py::gil_scoped_release release;

            cv::Mat encoded(
                1,
                static_cast<int>(data.size()),
                CV_8UC1,
                data.data()
            );

            cv::Mat frame = cv::imdecode(
                encoded,
                cv::IMREAD_COLOR
            );

            if (frame.empty()) {

                throw invalid_argument(
                    "Could not decode camera frame."
                );
            }

            lock_guard<mutex> lock(mutex_);

            measurements =
                engine_.processFrame(frame);
        }

        return measurementsToDict(measurements);
    }

    // Retrieve latest measurements
    py::dict measurements()
    {
        CVMeasurements result;

        {
            py::gil_scoped_release release;

            lock_guard<mutex> lock(mutex_);

            result = engine_.measurements();
        }

        return measurementsToDict(result);
    }

    // Reset tracking and calibration
    void reset()
    {
        py::gil_scoped_release release;

        lock_guard<mutex> lock(mutex_);

        engine_.reset();
    }

    // Check calibration status
    bool isCalibrated()
    {
        py::gil_scoped_release release;

        lock_guard<mutex> lock(mutex_);

        return engine_.isCalibrated();
    }

    // Check puck model availability
    bool puckModelAvailable()
    {
        py::gil_scoped_release release;

        lock_guard<mutex> lock(mutex_);

        return engine_.puckModelAvailable();
    }

private:

    VisionEngine engine_;

    mutex mutex_;
};

// Expose C++ engine to Python
PYBIND11_MODULE(triplethr3at_cv, module)
{
    module.doc() =
        "TripleThr3at C++ Computer Vision Engine";

    module.attr("__version__") = "1.0.0";

    module.attr("SCHEMA_VERSION") = "1.0";

    py::class_<PythonVisionEngine> visionEngine(
        module,
        "VisionEngine"
    );

    visionEngine.def(
        py::init<
            const std::string&,
            const std::string&
        >(),

        py::arg("pose_model_path") =
            "models/yolov8n-pose.onnx",

        py::arg("puck_model_path") =
            "models/hockey-puck.onnx"
    );

    visionEngine.def(
        "process_frame",
        &PythonVisionEngine::processFrame,
        py::arg("frame"),
        "Process a uint8 BGR NumPy image."
    );

    visionEngine.def(
        "process_frame_with_overlay",
        &PythonVisionEngine::processFrameWithOverlay,
        py::arg("frame"),
        "Return measurements and annotated image."
    );

    visionEngine.def(
        "process_encoded_frame",
        &PythonVisionEngine::processEncodedFrame,
        py::arg("image"),
        "Process encoded JPEG or PNG bytes."
    );

    visionEngine.def(
        "measurements",
        &PythonVisionEngine::measurements,
        "Return latest CV measurements."
    );

    visionEngine.def(
        "reset",
        &PythonVisionEngine::reset,
        "Reset tracking and calibration."
    );

    visionEngine.def(
        "is_calibrated",
        &PythonVisionEngine::isCalibrated
    );

    visionEngine.def(
        "puck_model_available",
        &PythonVisionEngine::puckModelAvailable
    );
}