
#pragma once

#include <opencv2/core.hpp>
#include <onnxruntime/onnxruntime_cxx_api.h>

#include <array>
#include <string>
#include <vector>

#include "cv_measurments.hpp"

// YOLO body pose tracking
class PoseTracker
{
public:

    explicit PoseTracker(
        const std::string& modelPath
    );

    // Process a camera frame
    PoseMeasurements process(
        const cv::Mat& frame
    );

    // Draw pose tracking results
    void draw(
        cv::Mat& frame,
        const PoseMeasurements& pose
    ) const;

    // Reset tracking history
    void reset();

private:

    // ONNX Runtime
    Ort::Env env_;

    Ort::SessionOptions options_;

    Ort::Session session_{nullptr};

    Ort::MemoryInfo memoryInfo_;

    std::string inputName_;
    std::string outputName_;

    // Model configuration
    static constexpr int imageSize_ = 640;

    static constexpr float confidenceThreshold_ = 0.50f;

    static constexpr float keypointThreshold_ = 0.50f;

    static constexpr float nmsThreshold_ = 0.45f;

    static constexpr float smoothingFactor_ = 0.25f;

    // Previous keypoint positions
    std::array<BodyKeypoint, 17> previousKeypoints_{};

    cv::Size previousFrameSize_{};

    // Calculate joint angles
    Measurement<float> calculateAngle(
        const BodyKeypoint& first,
        const BodyKeypoint& middle,
        const BodyKeypoint& last
    ) const;

    // Smooth body keypoints
    void smoothKeypoints(
        PoseMeasurements& pose
    );

    // Estimate head orientation using facial landmarks
    Measurement<float> calculateHeadPitchRatio(
        const PoseMeasurements& pose
    ) const;

    // Calculate body measurements
    void calculateMeasurements(
        PoseMeasurements& pose
    ) const;
};
