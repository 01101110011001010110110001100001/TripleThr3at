
#pragma once

#include <opencv2/core.hpp>
#include <vector>
#include <string>

#include "cv_measurments.hpp"

// Stationary hockey training zone
class TrainingZone
{
public:

    enum class Status {
        Waiting,
        Unknown,
        Inside,
        Outside
    };

    // Update training zone and player position
    void update(
        cv::Size size,
        const cv::Rect& body,
        cv::Point left,
        cv::Point right,
        bool valid,
        float confidence = 1.0f
    );

    // Reset training zone
    void reset();

    // Draw training zone
    void draw(cv::Mat& image) const;

    // Check whether a point is inside the zone
    bool contains(cv::Point2f point) const;

    // Check whether the zone has initialized
    bool initialized() const {
        return !polygon_.empty();
    }

    // Return current zone status
    Status status() const {
        return status_;
    }

    // Return training zone boundaries
    const std::vector<cv::Point>& corners() const {
        return polygon_;
    }

    // Return calibration reference height
    float referenceHeight() const {
        return height_;
    }

    // Return current status message
    const std::string& feedback() const {
        return feedback_;
    }

    // Return structured zone measurements
    ZoneMeasurements measurements() const;

private:

    // Training zone boundaries
    std::vector<cv::Point> polygon_;

    // Initial player position
    cv::Point2f anchor_{};

    // Apparent player height
    float height_ = 0.0f;

    // Consecutive stable frames
    int stable_ = 0;

    // Original camera dimensions
    cv::Size size_{};

    // Current training zone status
    Status status_ = Status::Waiting;

    // Current ankle positions
    cv::Point2f leftAnkle_{};
    cv::Point2f rightAnkle_{};

    bool anklesAvailable_ = false;

    // Consecutive outside detections
    int outsideFrames_ = 0;

    // Measurement confidence
    float confidence_ = 0.0f;

    // Initialization and tracking thresholds
    static constexpr int requiredStableFrames_ = 5;

    static constexpr int requiredOutsideFrames_ = 5;

    static constexpr float minimumBodyHeight_ = 0.15f;

    static constexpr float maximumBodyHeight_ = 0.98f;

    static constexpr float boundaryTolerance_ = 0.035f;

    // Current initialization feedback
    std::string feedback_ =
        "Waiting for player";
};
