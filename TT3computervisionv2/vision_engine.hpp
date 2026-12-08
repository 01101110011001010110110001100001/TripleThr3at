
#pragma once

#include <opencv2/core.hpp>

#include <string>
#include <memory>
#include <chrono>

#include "cv_measurments.hpp"
#include "pose_tracking.hpp"
#include "puck_tracking.hpp"
#include "training_zone.hpp"
#include "calibration.hpp"

// Central computer vision controller
class VisionEngine
{
public:

    VisionEngine(
        const std::string& poseModelPath =
            "models/yolov8n-pose.onnx",

        const std::string& puckModelPath =
            "models/hockey-puck.onnx"
    );

    // Process a single camera frame
    CVMeasurements processFrame(
        const cv::Mat& frame
    );

    // Draw all tracking overlays
    void draw(
        cv::Mat& frame
    ) const;

    // Reset all tracking components
    void reset();

    // Return latest measurements
    const CVMeasurements& measurements() const {

        return measurements_;
    }

    // Check puck model availability
    bool puckModelAvailable() const {

        return puckTracker_ != nullptr;
    }

    // Check calibration status
    bool isCalibrated() const {

        return measurements_.calibration.calibrated;
    }

private:

    // Computer vision components
    PoseTracker poseTracker_;

    std::unique_ptr<PuckTracker> puckTracker_;

    TrainingZone trainingZone_;

    Calibration calibration_;

    // Current measurements
    CVMeasurements measurements_;

    // Camera resolution tracking
    cv::Size previousFrameSize_{};

    // Session timestamp
    std::chrono::steady_clock::time_point sessionStart_;

    // Performance tracking
    std::chrono::steady_clock::time_point previousFrameTime_{};

    bool previousFrameAvailable_ = false;

    float smoothedFPS_ = 0.0f;

    static constexpr float fpsSmoothingFactor_ = 0.15f;

    // Head tracking and warning timing
    bool headWasDown_ = false;

    std::chrono::steady_clock::time_point headDownSince_{};

    std::chrono::steady_clock::time_point lastHeadFrame_{};

    std::chrono::steady_clock::time_point lastAudioWarning_{};

    void updateHeadTracking(
        std::chrono::steady_clock::time_point now
    );

    // Update training zone
    void updateTrainingZone(
        const cv::Mat& frame
    );

    // Normalize player measurements
    void normalizeMeasurements();

    // Update puck tracking
    void updatePuck(
        const cv::Mat& frame
    );

    // Check puck training zone boundaries
    void updatePuckZone();

    // Draw measurement information
    void drawMeasurements(
        cv::Mat& frame
    ) const;

    // Draw performance information
    void drawPerformance(
        cv::Mat& frame
    ) const;

    // Improve overlay readability
    void drawReadableText(
        cv::Mat& frame,
        const std::string& text,
        cv::Point position,
        double scale,
        cv::Scalar color,
        int thickness = 1
    ) const;
};

