
#pragma once

#include <opencv2/core.hpp>
#include <opencv2/video/tracking.hpp>

#include <onnxruntime/onnxruntime_cxx_api.h>

#include <string>
#include <vector>
#include <chrono>

#include "cv_measurments.hpp"

class PuckTracker
{
public:

    explicit PuckTracker(
        const std::string& modelPath
    );

    PuckMeasurements process(
        const cv::Mat& frame,
        float referenceBodyHeight = 0.0f
    );

    void draw(
        cv::Mat& frame,
        const PuckMeasurements& puck
    ) const;

    void reset();

private:

    // ONNX Runtime components
    Ort::Env env_;

    Ort::SessionOptions options_;

    Ort::Session session_{nullptr};

    Ort::MemoryInfo memoryInfo_;

    std::string inputName_;

    std::string outputName_;

    // Existing detection configuration
    static constexpr int imageSize_ = 640;

    static constexpr float confidenceThreshold_ = 0.50f;

    static constexpr float nmsThreshold_ = 0.45f;

    // Continued tracking configuration
    static constexpr float maintenanceThreshold_ = 0.25f;

    static constexpr float maximumPredictionSeconds_ = 0.35f;

    // Previous puck measurements
    cv::Point2f previousPosition_{};

    cv::Point2f previousVelocity_{};

    float previousConfidence_ = 0.0f;

    bool previousAvailable_ = false;

    bool velocityAvailable_ = false;

    std::chrono::steady_clock::time_point previousTime_{};

    cv::Size previousFrameSize_{};

    // Puck trajectory
    std::vector<cv::Point2f> trajectory_;

    static constexpr int maxTrajectoryPoints_ = 60;

    static constexpr float smoothingFactor_ = 0.40f;

    // Kalman filter
    cv::KalmanFilter kalman_;

    bool kalmanInitialized_ = false;

    cv::Point2f predictedPosition_{};

    cv::Rect2f previousBoundingBox_{};

    std::chrono::steady_clock::time_point filterTime_{};

    int missedFrames_ = 0;

    // Initialize motion prediction
    void initializeKalman(
        const cv::Point2f& position
    );

    // Predict the next puck position
    cv::Point2f predictPosition(
        float deltaTime
    );

    // Correct prediction using actual detection
    void correctPrediction(
        const cv::Point2f& position
    );

    // Handle temporary detection loss
    PuckMeasurements handleMissedDetection(
        const cv::Mat& frame,
        std::chrono::steady_clock::time_point currentTime
    );

    // Draw circular tracking indicator
    void drawTrackingIndicator(
        cv::Mat& frame,
        const cv::Point2f& position,
        const cv::Rect2f& boundingBox,
        bool predicted
    ) const;
};
