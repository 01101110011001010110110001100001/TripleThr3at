#include "vision_engine.hpp"

#include <opencv2/opencv.hpp>

#include <iostream>
#include <algorithm>
#include <filesystem>
#include <exception>

using namespace std;

// Initialize computer vision components
VisionEngine::VisionEngine(
    const string& poseModelPath,
    const string& puckModelPath
)
    : poseTracker_(poseModelPath),
      sessionStart_(
          chrono::steady_clock::now()
      )
{
    if (filesystem::exists(puckModelPath)) {

        try {

            puckTracker_ =
                make_unique<PuckTracker>(
                    puckModelPath
                );

        } catch (const exception& e) {

            cerr << "Puck model error: "
                 << e.what()
                 << endl;
        }

    } else {

        cout << "Puck model unavailable. "
             << "Continuing with pose tracking."
             << endl;
    }

    cout << "Vision engine initialized!"
         << endl;
}

// Reset all computer vision components
void VisionEngine::reset()
{
    poseTracker_.reset();

    trainingZone_.reset();

    calibration_.reset();

    if (puckTracker_) {

        puckTracker_->reset();
    }

    measurements_ = CVMeasurements{};

    previousFrameSize_ = cv::Size();

    previousFrameAvailable_ = false;

    previousFrameTime_ = {};

    smoothedFPS_ = 0.0f;

    // Reset head tracking and warning timing
    headWasDown_ = false;

    headDownSince_ = {};

    lastHeadFrame_ = {};

    lastAudioWarning_ = {};
}

// Process original camera frame
CVMeasurements VisionEngine::processFrame(
    const cv::Mat& frame
)
{
    if (frame.empty() ||
        frame.type() != CV_8UC3) {

        reset();

        return measurements_;
    }

    const auto currentTime =
        chrono::steady_clock::now();

    // Reset after camera resolution changes
    if (frame.size() != previousFrameSize_) {

        reset();

        previousFrameSize_ = frame.size();
    }

    measurements_ = CVMeasurements{};

    // Calculate processed frame rate
    if (previousFrameAvailable_) {

        float deltaTime =
            chrono::duration<float>(
                currentTime - previousFrameTime_
            ).count();

        if (deltaTime > 0.0f) {

            float currentFPS =
                1.0f / deltaTime;

            if (smoothedFPS_ <= 0.0f) {

                smoothedFPS_ = currentFPS;

            } else {

                smoothedFPS_ =
                    smoothedFPS_ *
                        (1.0f - fpsSmoothingFactor_) +

                    currentFPS *
                        fpsSmoothingFactor_;
            }
        }
    }

    previousFrameTime_ = currentTime;

    previousFrameAvailable_ = true;

    measurements_.performance.fps =
        smoothedFPS_;

    // Store frame information
    measurements_.timestampMs =
        chrono::duration_cast<chrono::milliseconds>(
            currentTime - sessionStart_
        ).count();

    measurements_.frameWidth = frame.cols;

    measurements_.frameHeight = frame.rows;

    // Measure pose processing time
    const auto poseStart =
        chrono::steady_clock::now();

    measurements_.pose =
        poseTracker_.process(frame);

    measurements_.performance.poseInferenceMs =
        chrono::duration<float, milli>(
            chrono::steady_clock::now() -
            poseStart
        ).count();

    // Update calibration
    measurements_.calibration =
        calibration_.update(
            frame,
            measurements_.pose
        );

    // Update head orientation and warning state
    updateHeadTracking(currentTime);

    // Update training zone
    updateTrainingZone(frame);

    // Normalize player measurements
    normalizeMeasurements();

    // Measure puck processing time
    const auto puckStart =
        chrono::steady_clock::now();

    updatePuck(frame);

    measurements_.performance.puckInferenceMs =
        chrono::duration<float, milli>(
            chrono::steady_clock::now() -
            puckStart
        ).count();

    // Retrieve training zone measurements
    measurements_.zone =
        trainingZone_.measurements();

    // Check puck boundaries
    updatePuckZone();

    // Measure total computer vision processing time
    measurements_.performance.totalProcessingMs =
        chrono::duration<float, milli>(
            chrono::steady_clock::now() -
            currentTime
        ).count();

    return measurements_;
}

// Initialize and update training zone
void VisionEngine::updateTrainingZone(
    const cv::Mat& frame
)
{
    const auto& pose =
        measurements_.pose;

    const auto& calibrationData =
        measurements_.calibration;

    const auto& joints =
        pose.keypoints;

    bool anklesVisible =
        pose.detected &&
        joints[15].visible &&
        joints[16].visible;

    float zoneConfidence = anklesVisible
        ? min({
            pose.confidence,
            joints[15].confidence,
            joints[16].confidence
        })
        : 0.0f;

    bool zoneTrackingAvailable =
        calibrationData.calibrated &&
        calibrationData.lightingAcceptable &&
        anklesVisible;

    if (!trainingZone_.initialized()) {

        zoneTrackingAvailable =
            zoneTrackingAvailable &&
            calibrationData.fullBodyVisible &&
            calibrationData.sufficientFloorSpace;
    }

    if (calibrationData.calibrated) {

        trainingZone_.update(
            frame.size(),
            cv::Rect(pose.boundingBox),
            cv::Point(joints[15].position),
            cv::Point(joints[16].position),
            zoneTrackingAvailable,
            zoneTrackingAvailable
                ? zoneConfidence
                : 0.0f
        );

    } else {

        trainingZone_.reset();
    }
}

// Normalize stance width
void VisionEngine::normalizeMeasurements()
{
    auto& pose =
        measurements_.pose;

    const auto& calibrationData =
        measurements_.calibration;

    pose.normalizedStanceWidth =
        Measurement<float>{};

    if (calibrationData.calibrated &&
        calibrationData.lightingAcceptable &&
        pose.stanceWidthPixels.available() &&
        calibrationData.referenceBodyHeight > 0.0f) {

        pose.normalizedStanceWidth.value =
            pose.stanceWidthPixels.value.value() /
            calibrationData.referenceBodyHeight;

        pose.normalizedStanceWidth.confidence =
            min(
                pose.stanceWidthPixels.confidence,
                pose.confidence
            );
    }
}

// Process live puck tracking
void VisionEngine::updatePuck(
    const cv::Mat& frame
)
{
    const auto& calibrationData =
        measurements_.calibration;

    measurements_.puck =
        PuckMeasurements{};

    if (!puckTracker_) {

        return;
    }

    // Preserve lighting requirements
    if (!calibrationData.lightingAcceptable) {

        puckTracker_->reset();

        return;
    }

    const float referenceHeight =
        calibrationData.calibrated
            ? calibrationData.referenceBodyHeight
            : 0.0f;

    measurements_.puck =
        puckTracker_->process(
            frame,
            referenceHeight
        );
}

// Check confirmed and predicted puck boundaries
void VisionEngine::updatePuckZone()
{
    auto& zone =
        measurements_.zone;

    const auto& puck =
        measurements_.puck;

    const auto& calibrationData =
        measurements_.calibration;

    zone.puckInside =
        Measurement<bool>{};

    zone.predictedPuckInside =
        Measurement<bool>{};

    if (!zone.initialized ||
        !calibrationData.calibrated ||
        !calibrationData.lightingAcceptable) {

        return;
    }

    // Confirmed puck boundary measurement
    if (puck.detected &&
        puck.position.available()) {

        zone.puckInside.value =
            trainingZone_.contains(
                puck.position.value.value()
            );

        zone.puckInside.confidence =
            puck.position.confidence;
    }

    // Estimated puck boundary measurement
    if (puck.trackingState ==
        PuckTrackingState::Predicted &&
        puck.predictedPosition.available()) {

        zone.predictedPuckInside.value =
            trainingZone_.contains(
                puck.predictedPosition.value.value()
            );

        zone.predictedPuckInside.confidence =
            puck.predictedPosition.confidence;
    }
}

// Draw readable text with dark outline
void VisionEngine::drawReadableText(
    cv::Mat& frame,
    const string& text,
    cv::Point position,
    double scale,
    cv::Scalar color,
    int thickness
) const
{
    cv::putText(
        frame,
        text,
        position,
        cv::FONT_HERSHEY_SIMPLEX,
        scale,
        cv::Scalar(0, 0, 0),
        thickness + 3,
        cv::LINE_AA
    );

    cv::putText(
        frame,
        text,
        position,
        cv::FONT_HERSHEY_SIMPLEX,
        scale,
        color,
        thickness,
        cv::LINE_AA
    );
}

// Draw all computer vision overlays
void VisionEngine::draw(
    cv::Mat& frame
) const
{
    if (frame.empty() ||
        frame.type() != CV_8UC3 ||
        frame.size() != previousFrameSize_) {

        return;
    }

    // Draw training zone
    if (measurements_.calibration.calibrated) {

        trainingZone_.draw(frame);

    } else {

        drawReadableText(
            frame,
            "Zone: Waiting for calibration",
            cv::Point(10, 45),
            0.55,
            cv::Scalar(0, 220, 255),
            2
        );
    }

    // Draw player skeleton
    poseTracker_.draw(
        frame,
        measurements_.pose
    );

    // Draw calibration information
    calibration_.draw(frame);

    // Draw live puck tracking
    if (puckTracker_) {

        puckTracker_->draw(
            frame,
            measurements_.puck
        );

    } else {

        drawReadableText(
            frame,
            "Puck: model unavailable",
            cv::Point(10, 170),
            0.55,
            cv::Scalar(0, 220, 255),
            2
        );
    }

    drawMeasurements(frame);

    drawPerformance(frame);

    // Draw transparent red head-down warning
    if (measurements_.headTracking.warningActive) {

        cv::Mat red(
            frame.size(),
            frame.type(),
            cv::Scalar(0, 0, 255)
        );

        // Blend red filter with original camera frame
        cv::addWeighted(
            frame,
            0.80,
            red,
            0.20,
            0.0,
            frame
        );

        const string warning =
            "KEEP YOUR HEAD UP!";

        int baseline = 0;

        const cv::Size textSize =
            cv::getTextSize(
                warning,
                cv::FONT_HERSHEY_SIMPLEX,
                0.85,
                2,
                &baseline
            );

        // Center warning without covering zone information
        drawReadableText(
            frame,
            warning,
            cv::Point(
                max(10, (frame.cols - textSize.width) / 2),
                frame.rows / 2
            ),
            0.85,
            cv::Scalar(255, 255, 255),
            2
        );

    } else if (
        !measurements_.calibration
            .neutralHeadPitchRatio.available()
    ) {

        // Display neutral head calibration instructions
        drawReadableText(
            frame,
            "Face camera, head up, hold still",
            cv::Point(10, frame.rows - 80),
            0.55,
            cv::Scalar(0, 220, 255),
            2
        );
    }
}

// Display computer vision measurements
void VisionEngine::drawMeasurements(
    cv::Mat& frame
) const
{
    const auto& pose =
        measurements_.pose;

    const auto& zone =
        measurements_.zone;

    const auto& joints =
        pose.keypoints;

    // Display normalized stance
    string stanceMessage =
        "Normalized stance: unavailable";

    if (pose.normalizedStanceWidth.available()) {

        stanceMessage =
            "Normalized stance: " +
            cv::format(
                "%.3f",
                pose.normalizedStanceWidth.value.value()
            );
    }

    drawReadableText(
        frame,
        stanceMessage,
        cv::Point(10, 145),
        0.50,
        cv::Scalar(255, 255, 255)
    );

    // Display ankle confidence
    bool anklesVisible =
        pose.detected &&
        joints[15].visible &&
        joints[16].visible;

    string ankleMessage =
        "Ankles - L: " +
        to_string(
            static_cast<int>(
                joints[15].confidence * 100
            )
        ) +
        "% R: " +
        to_string(
            static_cast<int>(
                joints[16].confidence * 100
            )
        ) +
        "%";

    cv::Scalar ankleColor = anklesVisible
        ? cv::Scalar(0, 255, 0)
        : cv::Scalar(0, 220, 255);

    drawReadableText(
        frame,
        ankleMessage,
        cv::Point(10, frame.rows - 50),
        0.6,
        ankleColor,
        2
    );

    // Display puck boundary status
    string puckZoneMessage =
        "Puck zone: unavailable";

    cv::Scalar puckZoneColor(
        0, 220, 255
    );

    if (zone.puckInside.available()) {

        bool inside =
            zone.puckInside.value.value();

        puckZoneMessage = inside
            ? "Puck zone: INSIDE"
            : "Puck zone: OUTSIDE";

        puckZoneColor = inside
            ? cv::Scalar(0, 255, 0)
            : cv::Scalar(0, 0, 255);

    } else if (
        zone.predictedPuckInside.available()
    ) {

        bool inside =
            zone.predictedPuckInside.value.value();

        puckZoneMessage = inside
            ? "Puck zone: ESTIMATED INSIDE"
            : "Puck zone: ESTIMATED OUTSIDE";

        puckZoneColor =
            cv::Scalar(0, 220, 255);
    }

    drawReadableText(
        frame,
        puckZoneMessage,
        cv::Point(10, 270),
        0.55,
        puckZoneColor,
        2
    );

    // Display player zone confidence
    string confidenceMessage =
        "Zone confidence: unavailable";

    if (zone.playerInside.available()) {

        confidenceMessage =
            "Zone confidence: " +
            to_string(
                static_cast<int>(
                    zone.confidence * 100
                )
            ) +
            "%";
    }

    drawReadableText(
        frame,
        confidenceMessage,
        cv::Point(10, frame.rows - 20),
        0.6,
        cv::Scalar(255, 255, 255),
        2
    );
}

// Display computer vision performance
void VisionEngine::drawPerformance(
    cv::Mat& frame
) const
{
    const auto& performance =
        measurements_.performance;

    const int x = max(
        10,
        frame.cols - 260
    );

    drawReadableText(
        frame,
        "FPS: " +
            cv::format(
                "%.1f",
                performance.fps
            ),
        cv::Point(x, 30),
        0.65,
        cv::Scalar(255, 255, 255),
        2
    );

    drawReadableText(
        frame,
        "Pose: " +
            cv::format(
                "%.1f ms",
                performance.poseInferenceMs
            ),
        cv::Point(x, 55),
        0.50,
        cv::Scalar(255, 255, 255)
    );

    drawReadableText(
        frame,
        "Puck: " +
            cv::format(
                "%.1f ms",
                performance.puckInferenceMs
            ),
        cv::Point(x, 80),
        0.50,
        cv::Scalar(255, 255, 255)
    );

    drawReadableText(
        frame,
        "Processing: " +
            cv::format(
                "%.1f ms",
                performance.totalProcessingMs
            ),
        cv::Point(x, 105),
        0.50,
        cv::Scalar(255, 255, 255)
    );
}

// Update head orientation and warning timing
void VisionEngine::updateHeadTracking(
    chrono::steady_clock::time_point now
)
{
    auto& head =
        measurements_.headTracking;

    const auto& ratio =
        measurements_.pose.headPitchRatio;

    const auto& neutral =
        measurements_.calibration.neutralHeadPitchRatio;

    // Reset continuous tracking after a long frame gap
    if (lastHeadFrame_ !=
            chrono::steady_clock::time_point{} &&
        now - lastHeadFrame_ >
            chrono::milliseconds(500)) {

        headWasDown_ = false;
    }

    lastHeadFrame_ = now;

    // The audio signal is for this frame only
    head.audioWarning = false;

    // Require reliable lighting and facial measurements; without them this
    // frame has no head reading, so none of the last one may carry over
    if (!measurements_.calibration.lightingAcceptable ||
        !ratio.available() ||
        !neutral.available()) {

        headWasDown_ = false;

        head = HeadTrackingMeasurements{};

        return;
    }

    // Compare current head position to neutral reference
    const float delta =
        ratio.value.value() -
        neutral.value.value();

    const float confidence =
        min(
            ratio.confidence,
            neutral.confidence
        );

    head.pitchDelta.value = delta;

    head.pitchDelta.confidence = confidence;

    // Separate thresholds prevent warning flickering
    const float threshold =
        headWasDown_ ? 0.10f : 0.18f;

    const bool down =
        delta >= threshold;

    head.headDown.value = down;

    head.headDown.confidence = confidence;

    if (down) {

        // Start timing when the head first moves downward
        if (!headWasDown_) {

            headDownSince_ = now;
        }

        head.durationMs =
            chrono::duration_cast<chrono::milliseconds>(
                now - headDownSince_
            ).count();

        // Activate warning after 750 milliseconds
        head.warningActive =
            head.durationMs >= 750;

        // Prevent repeated audio warnings every frame
        if (head.warningActive &&
            (
                lastAudioWarning_ ==
                    chrono::steady_clock::time_point{} ||

                now - lastAudioWarning_ >=
                    chrono::seconds(3)
            )) {

            head.audioWarning = true;

            lastAudioWarning_ = now;
        }

    } else {

        // Head back up: the warning and its timing end here
        head.durationMs = 0;

        head.warningActive = false;
    }

    headWasDown_ = down;
}