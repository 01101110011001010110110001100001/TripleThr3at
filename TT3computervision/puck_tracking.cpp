
#include "ort_session.hpp"
#include "puck_tracking.hpp"

#include <opencv2/opencv.hpp>
#include <opencv2/dnn/dnn.hpp>

#include <iostream>
#include <cstdlib>
#include <algorithm>
#include <cmath>
#include <stdexcept>
#include <filesystem>
#include <cstdint>
#include <limits>

using namespace std;

// Initialize puck detection model
PuckTracker::PuckTracker(
    const string& modelPath
)
    : env_(
        ORT_LOGGING_LEVEL_WARNING,
        "TripleThr3at-Puck"
      ),
      memoryInfo_(
        Ort::MemoryInfo::CreateCpu(
            OrtArenaAllocator,
            OrtMemTypeDefault
        )
      )
{
    const auto configure = [](Ort::SessionOptions& options) {

        options.SetGraphOptimizationLevel(
            GraphOptimizationLevel::ORT_ENABLE_ALL
        );

        // 4 threads: measured 60 ms a frame on 2, 37 ms on 4 (M3 Pro)
        options.SetIntraOpNumThreads(4);

        // Optional CPU thread tuning for benchmarking
        if (const char* setting =
                std::getenv("TT3_PUCK_THREADS")) {

            const int threads =
                std::atoi(setting);

            if (threads >= 1 && threads <= 16) {

                options.SetIntraOpNumThreads(
                    threads
                );
            }
        }
    };

    const filesystem::path path(modelPath);

    session_ = createOrtSession(
        env_,
        path.c_str(),
        options_,
        configure,
        "Hockey puck"
    );

    Ort::AllocatorWithDefaultOptions allocator;

    auto inputName =
        session_.GetInputNameAllocated(
            0,
            allocator
        );

    auto outputName =
        session_.GetOutputNameAllocated(
            0,
            allocator
        );

    inputName_ = inputName.get();

    outputName_ = outputName.get();

    cout << "Hockey puck model loaded successfully!"
         << endl;
}

// Reset puck tracking
void PuckTracker::reset()
{
    previousPosition_ = {};

    previousVelocity_ = {};

    previousConfidence_ = 0.0f;

    previousAvailable_ = false;

    velocityAvailable_ = false;

    previousTime_ = {};

    previousFrameSize_ = cv::Size();

    trajectory_.clear();

    kalmanInitialized_ = false;

    predictedPosition_ = {};

    previousBoundingBox_ = {};

    filterTime_ = {};

    missedFrames_ = 0;
}

// Initialize Kalman filter
void PuckTracker::initializeKalman(
    const cv::Point2f& position
)
{
    // State: x, y, velocity x, velocity y
    kalman_.init(
        4,
        2,
        0,
        CV_32F
    );

    kalman_.transitionMatrix =
        cv::Mat(cv::Matx<float, 4, 4>(
            1, 0, 0, 0,
            0, 1, 0, 0,
            0, 0, 1, 0,
            0, 0, 0, 1
        ));

    kalman_.measurementMatrix =
        cv::Mat(cv::Matx<float, 2, 4>(
            1, 0, 0, 0,
            0, 1, 0, 0
        ));

    cv::setIdentity(
        kalman_.measurementNoiseCov,
        cv::Scalar::all(9.0)
    );

    kalman_.errorCovPost =
        cv::Mat(cv::Matx<float, 4, 4>(
            25, 0, 0, 0,
            0, 25, 0, 0,
            0, 0, 10000, 0,
            0, 0, 0, 10000
        ));

    kalman_.statePost =
        cv::Mat(cv::Matx<float, 4, 1>(
            position.x,
            position.y,
            0.0f,
            0.0f
        ));

    predictedPosition_ = position;

    kalmanInitialized_ = true;
}

// Predict puck movement
cv::Point2f PuckTracker::predictPosition(
    float deltaTime
)
{
    kalman_.transitionMatrix.at<float>(0, 2) =
        deltaTime;

    kalman_.transitionMatrix.at<float>(1, 3) =
        deltaTime;

    // Process noise allows acceleration
    const float dt2 = deltaTime * deltaTime;

    const float dt3 = dt2 * deltaTime;

    const float dt4 = dt2 * dt2;

    const float accelerationVariance = 250000.0f;

    kalman_.processNoiseCov =
        accelerationVariance *
        cv::Mat(cv::Matx<float, 4, 4>(
            dt4 / 4, 0, dt3 / 2, 0,
            0, dt4 / 4, 0, dt3 / 2,
            dt3 / 2, 0, dt2, 0,
            0, dt3 / 2, 0, dt2
        ));

    cv::Mat prediction = kalman_.predict();

    return cv::Point2f(
        prediction.at<float>(0),
        prediction.at<float>(1)
    );
}

// Correct prediction using actual puck detection
void PuckTracker::correctPrediction(
    const cv::Point2f& position
)
{
    cv::Mat measurement =
        cv::Mat(cv::Matx<float, 2, 1>(
            position.x,
            position.y
        ));

    kalman_.correct(measurement);
}

// Handle temporary detection loss
PuckMeasurements PuckTracker::handleMissedDetection(
    const cv::Mat& frame,
    chrono::steady_clock::time_point currentTime
)
{
    PuckMeasurements puck;

    if (!previousAvailable_ ||
        !kalmanInitialized_) {

        reset();

        previousFrameSize_ = frame.size();

        return puck;
    }

    float elapsed =
        chrono::duration<float>(
            currentTime - previousTime_
        ).count();

    // Stop prediction after recovery window
    if (elapsed < 0.0f ||
        elapsed >= maximumPredictionSeconds_) {

        reset();

        previousFrameSize_ = frame.size();

        return puck;
    }

    // Reject predictions outside the camera
    if (!isfinite(predictedPosition_.x) ||
        !isfinite(predictedPosition_.y) ||
        predictedPosition_.x < 0 ||
        predictedPosition_.y < 0 ||
        predictedPosition_.x >= frame.cols ||
        predictedPosition_.y >= frame.rows) {

        reset();

        previousFrameSize_ = frame.size();

        return puck;
    }

    missedFrames_++;

    puck.trackingState =
        PuckTrackingState::Predicted;

    puck.detected = false;

    puck.missedFrames = missedFrames_;

    puck.predictionAgeMs =
        elapsed * 1000.0f;

    // Reduce prediction confidence over time
    float confidence =
        previousConfidence_ *
        (1.0f -
         elapsed / maximumPredictionSeconds_);

    confidence = clamp(
        confidence,
        0.0f,
        1.0f
    );

    puck.predictedPosition.value =
        predictedPosition_;

    puck.predictedPosition.confidence =
        confidence;

    // Preserve last known puck dimensions
    puck.boundingBox = cv::Rect2f(
        predictedPosition_.x -
            previousBoundingBox_.width / 2.0f,

        predictedPosition_.y -
            previousBoundingBox_.height / 2.0f,

        previousBoundingBox_.width,

        previousBoundingBox_.height
    );

    // Preserve confirmed trajectory
    puck.trajectory = trajectory_;

    return puck;
}

// Process live puck tracking
PuckMeasurements PuckTracker::process(
    const cv::Mat& frame,
    float referenceBodyHeight
)
{
    PuckMeasurements puck;

    if (frame.empty() ||
        frame.type() != CV_8UC3) {

        reset();

        return puck;
    }

    // Reset after camera resolution changes
    if (frame.size() != previousFrameSize_) {

        reset();

        previousFrameSize_ = frame.size();
    }

    const auto currentTime =
        chrono::steady_clock::now();

    // Expire stale tracking state
    if (previousAvailable_) {

        float elapsed =
            chrono::duration<float>(
                currentTime - previousTime_
            ).count();

        if (elapsed > 0.5f ||
            (missedFrames_ > 0 &&
             elapsed >= maximumPredictionSeconds_)) {

            reset();

            previousFrameSize_ = frame.size();
        }
    }

    // Predict puck position before inference
    if (kalmanInitialized_) {

        float deltaTime =
            chrono::duration<float>(
                currentTime - filterTime_
            ).count();

        deltaTime = clamp(
            deltaTime,
            0.001f,
            0.5f
        );

        predictedPosition_ =
            predictPosition(deltaTime);

        filterTime_ = currentTime;
    }

    // Preserve original image preprocessing
    const float scale = min(
        static_cast<float>(imageSize_) / frame.cols,
        static_cast<float>(imageSize_) / frame.rows
    );

    const int resizedWidth = clamp(
        cvRound(frame.cols * scale),
        1,
        imageSize_
    );

    const int resizedHeight = clamp(
        cvRound(frame.rows * scale),
        1,
        imageSize_
    );

    const float scaleX =
        static_cast<float>(resizedWidth) /
        frame.cols;

    const float scaleY =
        static_cast<float>(resizedHeight) /
        frame.rows;

    const int paddingX =
        (imageSize_ - resizedWidth) / 2;

    const int paddingY =
        (imageSize_ - resizedHeight) / 2;

    cv::Mat resized;

    cv::resize(
        frame,
        resized,
        cv::Size(
            resizedWidth,
            resizedHeight
        )
    );

    cv::Mat letterboxed(
        imageSize_,
        imageSize_,
        CV_8UC3,
        cv::Scalar(114, 114, 114)
    );

    resized.copyTo(
        letterboxed(
            cv::Rect(
                paddingX,
                paddingY,
                resizedWidth,
                resizedHeight
            )
        )
    );

    cv::Mat blob =
        cv::dnn::blobFromImage(
            letterboxed,
            1.0 / 255.0,
            cv::Size(imageSize_, imageSize_),
            cv::Scalar(),
            true,
            false,
            CV_32F
        );

    vector<int64_t> inputShape = {
        1,
        3,
        imageSize_,
        imageSize_
    };

    Ort::Value inputTensor =
        Ort::Value::CreateTensor<float>(
            memoryInfo_,
            blob.ptr<float>(),
            blob.total(),
            inputShape.data(),
            inputShape.size()
        );

    const char* inputNames[] = {
        inputName_.c_str()
    };

    const char* outputNames[] = {
        outputName_.c_str()
    };

    // Run YOLO inference
    auto outputs = session_.Run(
        Ort::RunOptions{nullptr},
        inputNames,
        &inputTensor,
        1,
        outputNames,
        1
    );

    auto tensorInfo =
        outputs[0].GetTensorTypeAndShapeInfo();

    auto shape = tensorInfo.GetShape();

    if (shape.size() != 3 ||
        shape[0] != 1 ||
        shape[1] != 5 ||
        shape[2] <= 0 ||
        tensorInfo.GetElementType() !=
            ONNX_TENSOR_ELEMENT_DATA_TYPE_FLOAT) {

        throw runtime_error(
            "Unexpected puck model output. "
            "Expected [1, 5, N]."
        );
    }

    const int64_t numCandidates = shape[2];

    const float* predictions =
        outputs[0].GetTensorData<float>();

    vector<cv::Rect2d> boxes;

    vector<float> scores;

    // Lower threshold only during active tracking
    const float activeThreshold =
        previousAvailable_
            ? maintenanceThreshold_
            : confidenceThreshold_;

    // Decode YOLO detections
    for (int64_t i = 0;
         i < numCandidates;
         ++i) {

        const float confidence =
            predictions[4 * numCandidates + i];

        if (!isfinite(confidence) ||
            confidence < activeThreshold ||
            confidence > 1.0f) {

            continue;
        }

        const float centerX =
            predictions[i];

        const float centerY =
            predictions[numCandidates + i];

        const float width =
            predictions[2 * numCandidates + i];

        const float height =
            predictions[3 * numCandidates + i];

        if (!isfinite(centerX) ||
            !isfinite(centerY) ||
            !isfinite(width) ||
            !isfinite(height) ||
            width <= 0 ||
            height <= 0) {

            continue;
        }

        float x1 =
            (centerX - width / 2 - paddingX) /
            scaleX;

        float y1 =
            (centerY - height / 2 - paddingY) /
            scaleY;

        float x2 =
            (centerX + width / 2 - paddingX) /
            scaleX;

        float y2 =
            (centerY + height / 2 - paddingY) /
            scaleY;

        x1 = clamp(
            x1, 0.0f,
            static_cast<float>(frame.cols)
        );

        x2 = clamp(
            x2, 0.0f,
            static_cast<float>(frame.cols)
        );

        y1 = clamp(
            y1, 0.0f,
            static_cast<float>(frame.rows)
        );

        y2 = clamp(
            y2, 0.0f,
            static_cast<float>(frame.rows)
        );

        if (x2 <= x1 ||
            y2 <= y1) {

            continue;
        }

        boxes.emplace_back(
            x1,
            y1,
            x2 - x1,
            y2 - y1
        );

        scores.push_back(confidence);
    }

    vector<int> indices;

    cv::dnn::NMSBoxes(
        boxes,
        scores,
        activeThreshold,
        nmsThreshold_,
        indices
    );

    // Select the most appropriate puck
    int selectedIndex = -1;

    if (!previousAvailable_) {

        // Preserve single-puck acquisition
        if (indices.size() == 1) {

            selectedIndex = indices[0];
        }

    } else {

        float bestCost =
            numeric_limits<float>::max();

        float elapsed =
            chrono::duration<float>(
                currentTime - previousTime_
            ).count();

        float previousSpeed =
            static_cast<float>(
                cv::norm(previousVelocity_)
            );

        float puckSize = max(
            previousBoundingBox_.width,
            previousBoundingBox_.height
        );

        float frameDiagonal =
            static_cast<float>(
                hypot(frame.cols, frame.rows)
            );

        // Adaptive spatial association
        float searchRadius = max(
            40.0f,
            puckSize * 4.0f
        );

        searchRadius +=
            previousSpeed * elapsed;

        searchRadius = min(
            searchRadius,
            frameDiagonal * 0.30f
        );

        for (int index : indices) {

            cv::Point2f center(
                static_cast<float>(
                    boxes[index].x +
                    boxes[index].width / 2
                ),

                static_cast<float>(
                    boxes[index].y +
                    boxes[index].height / 2
                )
            );

            float predictedDistance =
                static_cast<float>(
                    cv::norm(
                        center - predictedPosition_
                    )
                );

            float previousDistance =
                static_cast<float>(
                    cv::norm(
                        center - previousPosition_
                    )
                );

            // Allow sudden direction changes
            float distance = min(
                predictedDistance,
                previousDistance
            );

            if (distance > searchRadius) {

                continue;
            }

            float cost =
                distance / max(searchRadius, 1.0f) +
                (1.0f - scores[index]) * 0.35f;

            if (cost < bestCost) {

                bestCost = cost;

                selectedIndex = index;
            }
        }

        // Reacquire a single strong detection
        // without connecting unrelated trajectories
        if (selectedIndex < 0 &&
            indices.size() == 1 &&
            scores[indices[0]] >=
                confidenceThreshold_) {

            selectedIndex = indices[0];

            reset();

            previousFrameSize_ = frame.size();
        }
    }

    // Predict instead of immediately losing tracking
    if (selectedIndex < 0) {

        return handleMissedDetection(
            frame,
            currentTime
        );
    }

    const int index = selectedIndex;

    puck.detected = true;

    puck.trackingState =
        PuckTrackingState::Detected;

    puck.confidence = scores[index];

    puck.boundingBox = cv::Rect2f(
        static_cast<float>(boxes[index].x),
        static_cast<float>(boxes[index].y),
        static_cast<float>(boxes[index].width),
        static_cast<float>(boxes[index].height)
    );

    const cv::Point2f position(
        puck.boundingBox.x +
            puck.boundingBox.width / 2,

        puck.boundingBox.y +
            puck.boundingBox.height / 2
    );

    // Keep actual measurements separate from predictions
    puck.position.value = position;

    puck.position.confidence =
        puck.confidence;

    // Initialize or correct Kalman filter
    if (!kalmanInitialized_) {

        initializeKalman(position);

    } else {

        correctPrediction(position);
    }

    filterTime_ = currentTime;

    // Preserve existing velocity calculations
    if (previousAvailable_) {

        const float deltaTime =
            chrono::duration<float>(
                currentTime - previousTime_
            ).count();

        if (deltaTime > 0.0f &&
            deltaTime <= 0.5f) {

            cv::Point2f velocity =
                (position - previousPosition_) /
                deltaTime;

            if (velocityAvailable_) {

                velocity =
                    previousVelocity_ *
                        (1.0f - smoothingFactor_) +

                    velocity *
                        smoothingFactor_;
            }

            const float speed =
                static_cast<float>(
                    cv::norm(velocity)
                );

            const float confidence = min(
                puck.confidence,
                previousConfidence_
            );

            puck.velocity.value = velocity;

            puck.velocity.confidence =
                confidence;

            puck.speedPixelsPerSecond.value =
                speed;

            puck.speedPixelsPerSecond.confidence =
                confidence;

            if (isfinite(referenceBodyHeight) &&
                referenceBodyHeight > 0.0f) {

                puck.normalizedSpeed.value =
                    speed / referenceBodyHeight;

                puck.normalizedSpeed.confidence =
                    confidence;
            }

            if (speed >= 5.0f) {

                float direction =
                    static_cast<float>(
                        atan2(
                            -velocity.y,
                            velocity.x
                        ) * 180.0 / CV_PI
                    );

                if (direction < 0.0f) {

                    direction += 360.0f;
                }

                puck.directionDegrees.value =
                    direction;

                puck.directionDegrees.confidence =
                    confidence;
            }

            previousVelocity_ = velocity;

            velocityAvailable_ = true;

        } else {

            velocityAvailable_ = false;

            trajectory_.clear();
        }
    }

    // Update confirmed tracking history
    previousPosition_ = position;

    previousTime_ = currentTime;

    previousConfidence_ = puck.confidence;

    previousAvailable_ = true;

    previousBoundingBox_ = puck.boundingBox;

    missedFrames_ = 0;

    trajectory_.push_back(position);

    if (trajectory_.size() >
        maxTrajectoryPoints_) {

        trajectory_.erase(
            trajectory_.begin()
        );
    }

    puck.trajectory = trajectory_;

    return puck;
}

// Draw circular puck tracking indicator
void PuckTracker::drawTrackingIndicator(
    cv::Mat& frame,
    const cv::Point2f& position,
    const cv::Rect2f& boundingBox,
    bool predicted
) const
{
    cv::Scalar color = predicted
        ? cv::Scalar(0, 220, 255)
        : cv::Scalar(0, 0, 255);

    int radius = max(
        12,
        cvRound(
            hypot(
                boundingBox.width,
                boundingBox.height
            ) / 2.0 + 5.0
        )
    );

    cv::Point center(
        cvRound(position.x),
        cvRound(position.y)
    );

    // Tracking circle
    cv::circle(
        frame,
        center,
        radius,
        color,
        2,
        cv::LINE_AA
    );

    // Puck center
    cv::circle(
        frame,
        center,
        3,
        color,
        -1,
        cv::LINE_AA
    );

    // Tracking crosshair
    cv::line(
        frame,
        center + cv::Point(-radius - 6, 0),
        center + cv::Point(-radius + 3, 0),
        color,
        2,
        cv::LINE_AA
    );

    cv::line(
        frame,
        center + cv::Point(radius - 3, 0),
        center + cv::Point(radius + 6, 0),
        color,
        2,
        cv::LINE_AA
    );

    cv::line(
        frame,
        center + cv::Point(0, -radius - 6),
        center + cv::Point(0, -radius + 3),
        color,
        2,
        cv::LINE_AA
    );

    cv::line(
        frame,
        center + cv::Point(0, radius - 3),
        center + cv::Point(0, radius + 6),
        color,
        2,
        cv::LINE_AA
    );
}

// Draw live puck tracking
void PuckTracker::draw(
    cv::Mat& frame,
    const PuckMeasurements& puck
) const
{
    if (frame.empty()) {

        return;
    }

    if (puck.trackingState ==
        PuckTrackingState::Lost) {

        cv::putText(
            frame,
            "Puck: unavailable",
            cv::Point(10, 170),
            cv::FONT_HERSHEY_SIMPLEX,
            0.55,
            cv::Scalar(0, 220, 255),
            2,
            cv::LINE_AA
        );

        return;
    }

    // Draw confirmed trajectory
    for (size_t i = 1;
         i < puck.trajectory.size();
         ++i) {

        cv::line(
            frame,
            puck.trajectory[i - 1],
            puck.trajectory[i],
            cv::Scalar(255, 200, 0),
            2,
            cv::LINE_AA
        );
    }

    // Draw estimated puck during recovery
    if (puck.trackingState ==
        PuckTrackingState::Predicted &&
        puck.predictedPosition.available()) {

        drawTrackingIndicator(
            frame,
            puck.predictedPosition.value.value(),
            puck.boundingBox,
            true
        );

        cv::putText(
            frame,
            "Puck: PREDICTING " +
                cv::format(
                    "%.0f ms",
                    puck.predictionAgeMs
                ),
            cv::Point(10, 170),
            cv::FONT_HERSHEY_SIMPLEX,
            0.55,
            cv::Scalar(0, 220, 255),
            2,
            cv::LINE_AA
        );

        cv::putText(
            frame,
            "Puck speed: unavailable",
            cv::Point(10, 195),
            cv::FONT_HERSHEY_SIMPLEX,
            0.5,
            cv::Scalar(255, 255, 255),
            1,
            cv::LINE_AA
        );

        return;
    }

    // Draw confirmed puck detection
    if (puck.position.available()) {

        const auto position =
            puck.position.value.value();

        drawTrackingIndicator(
            frame,
            position,
            puck.boundingBox,
            false
        );

        // Draw movement direction
        if (puck.velocity.available() &&
            puck.directionDegrees.available()) {

            auto velocity =
                puck.velocity.value.value();

            float magnitude =
                static_cast<float>(
                    cv::norm(velocity)
                );

            if (magnitude > 0.0f) {

                float arrowLength = min(
                    magnitude * 0.10f,
                    80.0f
                );

                cv::arrowedLine(
                    frame,
                    position,
                    position +
                        velocity *
                        (arrowLength / magnitude),
                    cv::Scalar(0, 255, 255),
                    2,
                    cv::LINE_AA,
                    0,
                    0.25
                );
            }
        }
    }

    // Display detection confidence
    string label =
        "Puck: " +
        to_string(
            static_cast<int>(
                puck.confidence * 100
            )
        ) + "%";

    cv::putText(
        frame,
        label,
        cv::Point(10, 170),
        cv::FONT_HERSHEY_SIMPLEX,
        0.55,
        cv::Scalar(0, 255, 0),
        2,
        cv::LINE_AA
    );

    // Display puck speed
    string speedLabel =
        "Puck speed: unavailable";

    if (puck.speedPixelsPerSecond.available()) {

        speedLabel =
            "Puck speed: " +
            cv::format(
                "%.1f",
                puck.speedPixelsPerSecond.value.value()
            ) +
            " px/s";
    }

    cv::putText(
        frame,
        speedLabel,
        cv::Point(10, 195),
        cv::FONT_HERSHEY_SIMPLEX,
        0.5,
        cv::Scalar(255, 255, 255),
        1,
        cv::LINE_AA
    );

    if (puck.normalizedSpeed.available()) {

        cv::putText(
            frame,
            "Normalized speed: " +
                cv::format(
                    "%.2f",
                    puck.normalizedSpeed.value.value()
                ) +
                " body heights/s",
            cv::Point(10, 220),
            cv::FONT_HERSHEY_SIMPLEX,
            0.5,
            cv::Scalar(255, 255, 255),
            1,
            cv::LINE_AA
        );
    }

    if (puck.directionDegrees.available()) {

        cv::putText(
            frame,
            "Puck direction: " +
                cv::format(
                    "%.1f",
                    puck.directionDegrees.value.value()
                ) +
                " deg",
            cv::Point(10, 245),
            cv::FONT_HERSHEY_SIMPLEX,
            0.5,
            cv::Scalar(255, 255, 255),
            1,
            cv::LINE_AA
        );
    }
}
