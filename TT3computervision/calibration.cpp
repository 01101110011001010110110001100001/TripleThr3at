
#include "calibration.hpp"

#include <opencv2/imgproc.hpp>
#include <algorithm>
#include <cmath>
#include <string>

using namespace std;

// Reset pending stability measurements
void Calibration::resetStability()
{
    stabilityStarted_ = false;

    candidateHeight_ = 0.0f;

    referenceAnchor_ = cv::Point2f(0, 0);

    stableSince_ = {};
}

// Clear pending head reference samples
void Calibration::resetHeadReference()
{
    headSum_ = 0.0f;

    headConfidenceSum_ = 0.0f;

    headSamples_ = 0;

    headSince_ = {};
}

// Learn the player's neutral (head-up) position: the average head pitch
// ratio over a stretch of frames where it holds steady. Independent of the
// body calibration, so it can finish before or after it.
void Calibration::updateHeadReference(
    const PoseMeasurements& pose
)
{
    if (measurements_.neutralHeadPitchRatio.available()) {

        return;
    }

    const auto& ratio = pose.headPitchRatio;

    // Requires good light and the full face (nose, eyes, ears)
    if (!measurements_.lightingAcceptable ||
        !ratio.available() ||
        !isfinite(ratio.value.value())) {

        resetHeadReference();

        return;
    }

    const float value = ratio.value.value();

    // Start over when the head moves away from the running average
    if (headSamples_ > 0 &&
        abs(value - headSum_ / headSamples_) > headTolerance_) {

        resetHeadReference();
    }

    const auto now =
        chrono::steady_clock::now();

    if (headSamples_ == 0) {

        headSince_ = now;
    }

    headSum_ += value;

    headConfidenceSum_ += ratio.confidence;

    headSamples_ += 1;

    const auto elapsed =
        chrono::duration_cast<chrono::milliseconds>(
            now - headSince_
        ).count();

    if (elapsed < requiredHeadMilliseconds_ ||
        headSamples_ < minimumHeadSamples_) {

        return;
    }

    measurements_.neutralHeadPitchRatio.value =
        headSum_ / headSamples_;

    measurements_.neutralHeadPitchRatio.confidence =
        headConfidenceSum_ / headSamples_;
}

// Reset all calibration data
void Calibration::reset()
{
    measurements_ = CalibrationMeasurements{};

    resetStability();

    resetHeadReference();

    measurements_.feedback =
        "Calibration required";
}

// Calculate average image brightness
float Calibration::calculateBrightness(
    const cv::Mat& frame
) const
{
    if (frame.empty()) {

        return 0.0f;
    }

    cv::Mat gray;

    if (frame.channels() == 3) {

        cv::cvtColor(
            frame,
            gray,
            cv::COLOR_BGR2GRAY
        );

    } else if (frame.channels() == 4) {

        cv::cvtColor(
            frame,
            gray,
            cv::COLOR_BGRA2GRAY
        );

    } else if (frame.channels() == 1) {

        gray = frame;

    } else {

        return 0.0f;
    }

    return static_cast<float>(
        cv::mean(gray)[0]
    );
}

// Check required body keypoints
bool Calibration::checkFullBody(
    const PoseMeasurements& pose
) const
{
    if (!pose.detected) {

        return false;
    }

    const auto& joints = pose.keypoints;

    // Require a visible head
    const bool headVisible =
        joints[0].visible ||
        joints[1].visible ||
        joints[2].visible ||
        joints[3].visible ||
        joints[4].visible;

    // Require major body joints
    return headVisible &&
           joints[5].visible &&
           joints[6].visible &&
           joints[11].visible &&
           joints[12].visible &&
           joints[13].visible &&
           joints[14].visible &&
           joints[15].visible &&
           joints[16].visible;
}

// Check available image space below ankles
bool Calibration::checkFloorSpace(
    const cv::Mat& frame,
    const PoseMeasurements& pose
) const
{
    if (frame.empty() ||
        !pose.detected ||
        pose.boundingBox.height <= 0.0f) {

        return false;
    }

    const auto& joints = pose.keypoints;

    if (!joints[15].visible ||
        !joints[16].visible) {

        return false;
    }

    const float lowestAnkle = max(
        joints[15].position.y,
        joints[16].position.y
    );

    const float availableFloor =
        frame.rows - 1.0f - lowestAnkle;

    const float requiredFloor =
        minimumFloorRatio_ *
        pose.boundingBox.height;

    return availableFloor >= requiredFloor;
}

// Update player and camera calibration
CalibrationMeasurements Calibration::update(
    const cv::Mat& frame,
    const PoseMeasurements& pose
)
{
    // Reject invalid camera frames
    if (frame.empty() ||
        frame.type() != CV_8UC3) {

        reset();

        measurements_.feedback =
            "Camera frame unavailable";

        return measurements_;
    }

    // Reset when camera resolution changes
    if (measurements_.frameSize != frame.size()) {

        reset();

        measurements_.frameSize = frame.size();
    }

    // Measure current lighting
    measurements_.averageBrightness =
        calculateBrightness(frame);

    measurements_.lightingAcceptable =
        measurements_.averageBrightness >=
            minimumBrightness_ &&
        measurements_.averageBrightness <=
            maximumBrightness_;

    // Learn the neutral head position whenever the face is in view
    updateHeadReference(pose);

    // Check current player visibility
    measurements_.fullBodyVisible =
        checkFullBody(pose);

    // Check available image space
    measurements_.sufficientFloorSpace =
        checkFloorSpace(frame, pose);

    // Monitor conditions after calibration
    if (measurements_.calibrated) {

        if (!measurements_.lightingAcceptable) {

            measurements_.feedback =
                "Warning: Adjust room lighting";

        } else if (!measurements_.fullBodyVisible) {

            measurements_.feedback =
                "Warning: Body partially unavailable";

        } else if (!measurements_.sufficientFloorSpace) {

            measurements_.feedback =
                "Warning: Show more floor";

        } else {

            measurements_.feedback =
                "Calibration complete";
        }

        return measurements_;
    }

    // Check insufficient lighting
    if (measurements_.averageBrightness <
        minimumBrightness_) {

        resetStability();

        measurements_.feedback =
            "Room too dark - increase lighting";

        return measurements_;
    }

    // Check excessive lighting
    if (measurements_.averageBrightness >
        maximumBrightness_) {

        resetStability();

        measurements_.feedback =
            "Room too bright - reduce lighting";

        return measurements_;
    }

    // Require one detected player
    if (!pose.detected) {

        resetStability();

        measurements_.feedback =
            "Stand in front of the camera";

        return measurements_;
    }

    // Require major body joints
    if (!measurements_.fullBodyVisible) {

        resetStability();

        measurements_.feedback =
            "Keep your entire body visible";

        return measurements_;
    }

    // Validate apparent player height
    const float bodyHeight =
        pose.boundingBox.height;

    if (!isfinite(bodyHeight) ||
        bodyHeight <= 0.0f) {

        resetStability();

        measurements_.feedback =
            "Player height unavailable";

        return measurements_;
    }

    const float bodyRatio =
        bodyHeight /
        static_cast<float>(frame.rows);

    // Player is too far away
    if (bodyRatio < minimumBodyRatio_) {

        resetStability();

        measurements_.feedback =
            "Move closer to the camera";

        return measurements_;
    }

    // Player is too close
    if (bodyRatio > maximumBodyRatio_) {

        resetStability();

        measurements_.feedback =
            "Move farther from the camera";

        return measurements_;
    }

    // Require space below the player
    if (!measurements_.sufficientFloorSpace) {

        resetStability();

        measurements_.feedback =
            "Adjust camera to show more floor";

        return measurements_;
    }

    // Calculate midpoint between ankles
    const auto& joints = pose.keypoints;

    const cv::Point2f center =
        (
            joints[15].position +
            joints[16].position
        ) * 0.5f;

    const auto now =
        chrono::steady_clock::now();

    // Establish a stable player reference
    if (!stabilityStarted_ ||
        cv::norm(center - referenceAnchor_) >
            positionTolerance_ * bodyHeight ||
        abs(bodyHeight - candidateHeight_) >
            heightTolerance_ * bodyHeight) {

        referenceAnchor_ = center;

        candidateHeight_ = bodyHeight;

        stableSince_ = now;

        stabilityStarted_ = true;
    }

    // Calculate time spent standing still
    const auto elapsed =
        chrono::duration_cast<chrono::milliseconds>(
            now - stableSince_
        ).count();

    // Calculate calibration progress
    const int progress = clamp(
        static_cast<int>(
            elapsed * 100 /
            requiredStableMilliseconds_
        ),
        0,
        100
    );

    measurements_.feedback =
        "Stand upright and still: " +
        to_string(progress) + "%";

    // Wait until player is stable
    if (elapsed < requiredStableMilliseconds_) {

        return measurements_;
    }

    // Store reference player height
    measurements_.referenceBodyHeight =
        candidateHeight_;

    // Complete calibration
    measurements_.calibrated = true;

    measurements_.feedback =
        "Calibration complete";

    return measurements_;
}

// Draw calibration feedback
void Calibration::draw(cv::Mat& frame) const
{
    if (frame.empty()) {

        return;
    }

    const bool conditionsAcceptable =
        measurements_.lightingAcceptable &&
        measurements_.fullBodyVisible &&
        measurements_.sufficientFloorSpace;

    // Green when calibration conditions are acceptable
    const cv::Scalar color =
        measurements_.calibrated &&
        conditionsAcceptable
            ? cv::Scalar(0, 255, 0)
            : cv::Scalar(0, 220, 255);

    // Display calibration status
    const string status =
        "Calibration: " +
        measurements_.feedback;

    cv::putText(
        frame,
        status,
        cv::Point(10, 70),
        cv::FONT_HERSHEY_SIMPLEX,
        0.55,
        color,
        2,
        cv::LINE_AA
    );

    // Display lighting measurement
    const string brightness =
        "Brightness: " +
        to_string(
            static_cast<int>(
                measurements_.averageBrightness
            )
        ) +
        "/255";

    cv::putText(
        frame,
        brightness,
        cv::Point(10, 95),
        cv::FONT_HERSHEY_SIMPLEX,
        0.50,
        cv::Scalar(255, 255, 255),
        1,
        cv::LINE_AA
    );

    // Display reference player height
    if (measurements_.calibrated) {

        const string height =
            "Reference height: " +
            to_string(
                static_cast<int>(
                    measurements_.referenceBodyHeight
                )
            ) +
            " px";

        cv::putText(
            frame,
            height,
            cv::Point(10, 120),
            cv::FONT_HERSHEY_SIMPLEX,
            0.50,
            cv::Scalar(255, 255, 255),
            1,
            cv::LINE_AA
        );
    }
}
