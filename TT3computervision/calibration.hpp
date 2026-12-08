
#pragma once

#include <opencv2/core.hpp>
#include <chrono>
#include <string>

#include "cv_measurments.hpp"

// Player and camera calibration
class Calibration
{
public:

    // Update calibration using camera and pose data
    CalibrationMeasurements update(
        const cv::Mat& frame,
        const PoseMeasurements& pose
    );

    // Reset calibration
    void reset();

    // Draw calibration feedback
    void draw(cv::Mat& frame) const;

    // Check calibration status
    bool isCalibrated() const {
        return measurements_.calibrated;
    }

    // Return reference player height
    float referenceHeight() const {
        return measurements_.referenceBodyHeight;
    }

    // Return current calibration measurements
    const CalibrationMeasurements& measurements() const {
        return measurements_;
    }

private:

    CalibrationMeasurements measurements_;

    // Initial player reference
    cv::Point2f referenceAnchor_{};

    float candidateHeight_ = 0.0f;

    bool stabilityStarted_ = false;

    std::chrono::steady_clock::time_point stableSince_{};

    // Calibration thresholds
    static constexpr float minimumBrightness_ = 45.0f;

    static constexpr float maximumBrightness_ = 235.0f;

    static constexpr float minimumBodyRatio_ = 0.15f;

    static constexpr float maximumBodyRatio_ = 0.98f;

    static constexpr float minimumFloorRatio_ = 0.04f;

    static constexpr float positionTolerance_ = 0.05f;

    static constexpr float heightTolerance_ = 0.10f;

    static constexpr int requiredStableMilliseconds_ = 1500;

    // Calculate average frame brightness
    float calculateBrightness(
        const cv::Mat& frame
    ) const;

    // Check required body keypoints
    bool checkFullBody(
        const PoseMeasurements& pose
    ) const;

    // Check available space below player
    bool checkFloorSpace(
        const cv::Mat& frame,
        const PoseMeasurements& pose
    ) const;

    // Neutral head position calibration
    float headSum_ = 0.0f;

    int headSamples_ = 0;

    std::chrono::steady_clock::time_point headSince_{};

    float headConfidenceSum_ = 0.0f;

    // Head reference thresholds: hold within this much of the running
    // average for this long. Kept well under the head-down threshold (a delta
    // of 0.13 since the ratio is normalised by eye width, see vision_engine)
    static constexpr float headTolerance_ = 0.08f;

    static constexpr int requiredHeadMilliseconds_ = 1500;

    static constexpr int minimumHeadSamples_ = 8;

    void resetHeadReference();

    void updateHeadReference(
        const PoseMeasurements& pose
    );

    // Clear pending stability measurements
    void resetStability();
};
