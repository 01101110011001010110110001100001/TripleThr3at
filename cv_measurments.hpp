
#pragma once

#include <opencv2/core.hpp>
#include <array>
#include <optional>
#include <string>
#include <vector>
#include <cstdint>

// Individual measurement with confidence
template <typename T>
struct Measurement
{
    std::optional<T> value;

    float confidence = 0.0f;

    bool available() const {
        return value.has_value();
    }
};

// Individual body keypoint
struct BodyKeypoint
{
    cv::Point2f position{};

    float confidence = 0.0f;

    bool visible = false;
};

// Player pose measurements
struct PoseMeasurements
{
    bool detected = false;

    float confidence = 0.0f;

    cv::Rect2f boundingBox{};

    std::array<BodyKeypoint, 17> keypoints{};

    Measurement<float> leftKneeAngle;
    Measurement<float> rightKneeAngle;

    Measurement<float> leftElbowAngle;
    Measurement<float> rightElbowAngle;

    Measurement<float> stanceWidthPixels;
    Measurement<float> normalizedStanceWidth;

    Measurement<float> torsoAngle;

    Measurement<cv::Point2f> bodyCenter;

    Measurement<float> headTiltAngle;
    Measurement<float> headPitchRatio;
};

// Camera and player calibration
struct CalibrationMeasurements
{
    bool calibrated = false;

    bool fullBodyVisible = false;

    bool sufficientFloorSpace = false;

    bool lightingAcceptable = false;

    float referenceBodyHeight = 0.0f;

    float averageBrightness = 0.0f;

    cv::Size frameSize{};

    Measurement<float> neutralHeadPitchRatio;

    std::string feedback = "Calibration required";
};

// Training zone states
enum class ZoneStatus
{
    Waiting,
    Unknown,
    Inside,
    Outside
};

// Training zone measurements
struct ZoneMeasurements
{
    ZoneStatus status = ZoneStatus::Waiting;

    bool initialized = false;

    float confidence = 0.0f;

    std::vector<cv::Point> corners;

    Measurement<bool> playerInside;

    Measurement<bool> puckInside;
    Measurement<bool> predictedPuckInside;
};

enum class PuckTrackingState {
    Lost,
    Detected,
    Predicted
};

// Puck position and movement measurements
struct PuckMeasurements
{
    bool detected = false;

    float confidence = 0.0f;

    cv::Rect2f boundingBox{};

    Measurement<cv::Point2f> position;

    Measurement<cv::Point2f> velocity;

    Measurement<float> speedPixelsPerSecond;

    Measurement<float> normalizedSpeed;

    Measurement<float> directionDegrees;

    std::vector<cv::Point2f> trajectory;

    PuckTrackingState trackingState = PuckTrackingState::Lost;

    Measurement<cv::Point2f> predictedPosition;

    int missedFrames = 0;

    float predictionAgeMs = 0.0f;
};

struct PerformanceMeasurements
{
    float fps = 0.0f;

    float poseInferenceMs = 0.0f;

    float puckInferenceMs = 0.0f;

    float totalProcessingMs = 0.0f;
};

// Head orientation and warning measurements
struct HeadTrackingMeasurements
{
    Measurement<bool> headDown;

    Measurement<float> pitchDelta;

    std::int64_t durationMs = 0;

    bool warningActive = false;

    bool audioWarning = false;
};

// Complete computer vision output
struct CVMeasurements
{
    std::int64_t timestampMs = 0;

    int frameWidth = 0;
    int frameHeight = 0;

    PoseMeasurements pose;

    CalibrationMeasurements calibration;

    ZoneMeasurements zone;

    PuckMeasurements puck;

    PerformanceMeasurements performance;

    HeadTrackingMeasurements headTracking;
};

